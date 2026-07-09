import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import pdf from 'pdf-parse/lib/pdf-parse.js'; // standard pure-js PDF parser path

import { 
  retrieveDocuments, 
  getQuestionsForProfile, 
  parseResumeText 
} from './services/rag.js';
import { generateWithGranite } from './services/watsonx.js';

// Resolve paths
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load dotenv from root
dotenv.config({ path: path.join(__dirname, '../.env') });

const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors());
app.use(express.json({ limit: '20mb' }));
app.use(express.raw({ type: 'application/pdf', limit: '10mb' }));

// Active configurations in-memory (overrides .env)
let activeConfig = {
  apiKey: process.env.IBM_WATSONX_APIKEY || '',
  projectId: process.env.IBM_WATSONX_PROJECT_ID || '',
  url: process.env.IBM_WATSONX_URL || 'https://us-south.ml.cloud.ibm.com',
  modelId: process.env.IBM_WATSONX_MODEL_ID || 'ibm/granite-3.0-8b-instruct'
};

// Current active profile
let activeProfile = {
  name: 'Candidate',
  targetRole: 'Software Engineer',
  experience: 'Mid',
  skills: [],
  targetCompany: 'Any Company',
  resumeText: ''
};

// Current mock interview session state
let activeSession = {
  questions: [],
  currentIndex: 0,
  history: [],
  isActive: false
};

// --- API ENDPOINTS ---

// Config endpoints
app.get('/api/config', (req, res) => {
  res.json({
    hasApiKey: !!activeConfig.apiKey,
    hasProjectId: !!activeConfig.projectId,
    url: activeConfig.url,
    modelId: activeConfig.modelId,
    mode: (activeConfig.apiKey && activeConfig.projectId) ? 'Live Watsonx/Granite' : 'Simulated/Offline'
  });
});

app.post('/api/config', (req, res) => {
  const { apiKey, projectId, url, modelId } = req.body;
  activeConfig = {
    apiKey: apiKey || '',
    projectId: projectId || '',
    url: url || 'https://us-south.ml.cloud.ibm.com',
    modelId: modelId || 'ibm/granite-3.0-8b-instruct'
  };
  console.log("Updated IBM Granite active config:", {
    hasApiKey: !!activeConfig.apiKey,
    hasProjectId: !!activeConfig.projectId,
    url: activeConfig.url,
    modelId: activeConfig.modelId
  });
  res.json({ success: true, config: { ...activeConfig, apiKey: !!activeConfig.apiKey ? '********' : '' } });
});

// Profile endpoints
app.get('/api/profile', (req, res) => {
  res.json(activeProfile);
});

app.post('/api/profile', (req, res) => {
  const { name, targetRole, experience, skills, targetCompany, resumeText } = req.body;
  
  activeProfile = {
    name: name || 'Candidate',
    targetRole: targetRole || 'Software Engineer',
    experience: experience || 'Mid',
    skills: Array.isArray(skills) ? skills : [],
    targetCompany: targetCompany || 'Any Company',
    resumeText: resumeText || ''
  };

  console.log(`Saved Candidate Profile: ${activeProfile.name} - ${activeProfile.targetRole} (${activeProfile.experience})`);
  res.json({ success: true, profile: activeProfile });
});

// Resume parser upload endpoint
app.post('/api/resume/upload', async (req, res) => {
  // Check if content-type is PDF
  if (req.headers['content-type'] !== 'application/pdf') {
    return res.status(400).json({ error: "Invalid Content-Type. Must be application/pdf" });
  }

  try {
    const data = await pdf(req.body);
    const resumeText = data.text;
    
    // Perform RAG parsing on resume text
    const parsed = parseResumeText(resumeText);
    
    // Update active profile skills & experience estimation
    activeProfile.resumeText = resumeText;
    activeProfile.skills = [...new Set([...activeProfile.skills, ...parsed.skills])];
    if (parsed.estimatedExp && parsed.estimatedExp !== 'Junior') {
      activeProfile.experience = parsed.estimatedExp;
    }

    res.json({
      success: true,
      textLength: resumeText.length,
      estimatedExperience: parsed.estimatedExp,
      extractedSkills: parsed.skills,
      profile: activeProfile
    });
  } catch (error) {
    console.error("Error parsing resume PDF:", error);
    res.status(500).json({ error: "Failed to parse PDF file. Ensure it is a valid PDF document." });
  }
});

// Generate RAG Prep Strategy
app.get('/api/strategy', async (req, res) => {
  const query = `${activeProfile.targetRole} ${activeProfile.experience} expectations ${activeProfile.targetCompany}`;
  
  // RAG: Retrieve context from recruitment documents
  const relevantDocs = retrieveDocuments(query, null, 3);
  const contextText = relevantDocs.map(d => `[Source: ${d.source}] ${d.title}\n${d.content}`).join('\n\n');

  // Build the prompt for IBM Granite
  const prompt = `
[PREPARATION_STRATEGY_GENERATION]
Generate a detailed interview preparation strategy and timeline for the following candidate profile.

Candidate Profile:
- Name: ${activeProfile.name}
- Job Role: ${activeProfile.targetRole}
- Experience Level: ${activeProfile.experience}
- Target Company: ${activeProfile.targetCompany}
- Skills Extracted: ${activeProfile.skills.join(', ') || 'General fundamentals'}

Retrieved RAG Context (Recruitment Insights & Expectations):
${contextText}

Generate a clear response in JSON format. The response must be a valid JSON object matching the schema below (do not include any text outside the JSON code block):
{
  "role": "${activeProfile.targetRole}",
  "experience": "${activeProfile.experience}",
  "industry_outlook": "Brief text explaining current trends and expectations for this role.",
  "preparation_roadmap": [
    {
      "phase": "Phase title",
      "duration": "Duration (e.g. Days 1-2)",
      "focus": "Specific action-oriented focus area."
    }
  ],
  "key_focus_areas": [
    "Specific core subject or soft skill topic"
  ],
  "retrieved_hr_tips": "Useful guidelines based on the retrieved expectations."
}
`;

  try {
    const responseText = await generateWithGranite(prompt, activeConfig);
    // Find JSON block
    const jsonMatch = responseText.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      const strategyData = JSON.parse(jsonMatch[0]);
      res.json(strategyData);
    } else {
      // Fallback if formatting was not clean JSON
      res.json({
        role: activeProfile.targetRole,
        experience: activeProfile.experience,
        industry_outlook: responseText,
        preparation_roadmap: [],
        key_focus_areas: ["Technical Fundamentals", "System/Product design", "STAR Behavioral Method"],
        retrieved_hr_tips: "Structure answers carefully and display active listening."
      });
    }
  } catch (error) {
    console.error("Strategy generation failed:", error);
    res.status(500).json({ error: "Failed to generate strategy." });
  }
});

// Retrieve Questions Bank
app.get('/api/questions', (req, res) => {
  const profileQuestions = getQuestionsForProfile(activeProfile.targetRole, activeProfile.experience, 6);
  
  // Attach RAG context to each question
  const questionsWithContext = profileQuestions.map(q => {
    // Search guidelines relevant to this question (e.g., technical or behavioral)
    const categoryDocs = retrieveDocuments(q.question, q.category, 2);
    return {
      ...q,
      retrieved_guidelines: categoryDocs.map(d => ({
        title: d.title,
        content: d.content,
        source: d.source
      }))
    };
  });

  res.json(questionsWithContext);
});

// Mock Interview Session Initiation
app.post('/api/interview/start', (req, res) => {
  const questions = getQuestionsForProfile(activeProfile.targetRole, activeProfile.experience, 5);
  
  activeSession = {
    questions: questions,
    currentIndex: 0,
    history: [],
    isActive: true
  };

  console.log(`Starting mock interview for ${activeProfile.name}. Total Questions: ${questions.length}`);
  res.json({
    success: true,
    totalQuestions: questions.length,
    firstQuestion: questions[0]
  });
});

// Evaluate Interview Answer (RAG + Granite)
app.post('/api/interview/answer', async (req, res) => {
  if (!activeSession.isActive) {
    return res.status(400).json({ error: "No active interview session. Please start a session first." });
  }

  const { questionId, answer } = req.body;
  const currentQ = activeSession.questions[activeSession.currentIndex];

  if (!currentQ || currentQ.id !== questionId) {
    return res.status(400).json({ error: "Mismatched question index." });
  }

  // RAG: Retrieve context (behavioral STAR guide, corporate guidelines, etc.)
  const ragDocs = retrieveDocuments(`${currentQ.category} ${currentQ.question}`, null, 2);
  const ragContext = ragDocs.map(d => `[Source: ${d.source}] ${d.title}\n${d.content}`).join('\n\n');

  // Build the prompt for IBM Granite assessment
  const prompt = `
[EVALUATE_INTERVIEW_ANSWER]
You are an expert interviewer evaluating a candidate's response to the following question.

Question Category: ${currentQ.category}
Candidate Target Role: ${activeProfile.targetRole}
Experience Level: ${activeProfile.experience}

Question: ${currentQ.question}
Model Ideal Answer: ${currentQ.model_answer}
Evaluation Rubric: ${currentQ.evaluation_rubric}

Candidate's Answer:
"${answer}"

Retrieved RAG Reference Context (Evaluation & Structural Guidelines):
${ragContext}

Evaluate the response objectively. Assess both the technical correctness (depth, metrics, reasoning) and soft skills (structure, delivery, STAR method alignment).
Provide the evaluation strictly in JSON format. The response must be a valid JSON object matching the schema below (do not include any conversational text outside the JSON code block):
{
  "overall_score": 80, // Score out of 100
  "technical_score": 75, // Score out of 100
  "soft_skill_score": 85, // Score out of 100
  "star_structure": "Good" or "Needs Improvement" or "Not Applicable",
  "strengths": [
    "Identify a specific strength in their response."
  ],
  "weaknesses": [
    "Identify a specific weakness or area missed in their response."
  ],
  "improvement_tips": [
    "Provide a practical actionable tip on how to improve this answer."
  ],
  "model_answer_comparison": "Briefly note how their response compares to the ideal model answer."
}
`;

  try {
    const responseText = await generateWithGranite(prompt, activeConfig);
    
    // Find JSON block
    const jsonMatch = responseText.match(/\{[\s\S]*\}/);
    let evaluation = {};
    if (jsonMatch) {
      evaluation = JSON.parse(jsonMatch[0]);
    } else {
      // Fallback parser if not formatted cleanly
      evaluation = {
        overall_score: answer.length > 50 ? 75 : 50,
        technical_score: answer.length > 50 ? 75 : 50,
        soft_skill_score: answer.length > 50 ? 75 : 50,
        star_structure: "Needs Improvement",
        strengths: ["Provided an answer."],
        weaknesses: ["Failed to format evaluation correctly."],
        improvement_tips: ["Explain your points in greater detail with examples."],
        model_answer_comparison: "Refer to the model answers in the question bank."
      };
    }

    // Save answer evaluation to active session history
    const historyItem = {
      question: currentQ.question,
      category: currentQ.category,
      userAnswer: answer,
      evaluation: evaluation
    };
    activeSession.history.push(historyItem);

    // Advance session index
    activeSession.currentIndex += 1;
    const isCompleted = activeSession.currentIndex >= activeSession.questions.length;
    
    if (isCompleted) {
      activeSession.isActive = false;
    }

    res.json({
      success: true,
      evaluation: evaluation,
      isCompleted: isCompleted,
      nextIndex: activeSession.currentIndex,
      nextQuestion: isCompleted ? null : activeSession.questions[activeSession.currentIndex]
    });
  } catch (error) {
    console.error("Evaluation failed:", error);
    res.status(500).json({ error: "Failed to evaluate answer." });
  }
});

// Session Analytics
app.get('/api/analytics', (req, res) => {
  const history = activeSession.history.length > 0 ? activeSession.history : [];
  
  if (history.length === 0) {
    return res.json({
      averageOverall: 0,
      averageTechnical: 0,
      averageSoftSkill: 0,
      starSuccessRate: 0,
      byCategory: { Technical: 0, Behavioral: 0, "Soft Skills": 0 },
      historySummary: []
    });
  }

  const overallSum = history.reduce((sum, item) => sum + (item.evaluation.overall_score || 0), 0);
  const techSum = history.reduce((sum, item) => sum + (item.evaluation.technical_score || 0), 0);
  const softSum = history.reduce((sum, item) => sum + (item.evaluation.soft_skill_score || 0), 0);
  
  const starCompliantCount = history.filter(item => 
    item.evaluation.star_structure === 'Good' || item.evaluation.star_structure === 'Perfect'
  ).length;

  const categories = {};
  history.forEach(item => {
    if (!categories[item.category]) {
      categories[item.category] = { sum: 0, count: 0 };
    }
    categories[item.category].sum += (item.evaluation.overall_score || 0);
    categories[item.category].count += 1;
  });

  const byCategory = {};
  Object.keys(categories).forEach(cat => {
    byCategory[cat] = Math.round(categories[cat].sum / categories[cat].count);
  });

  res.json({
    averageOverall: Math.round(overallSum / history.length),
    averageTechnical: Math.round(techSum / history.length),
    averageSoftSkill: Math.round(softSum / history.length),
    starSuccessRate: Math.round((starCompliantCount / history.length) * 100),
    byCategory: byCategory,
    historySummary: history.map(h => ({
      question: h.question.substring(0, 45) + '...',
      category: h.category,
      score: h.evaluation.overall_score
    }))
  });
});

app.listen(PORT, () => {
  console.log(`Interview Trainer Server running on http://localhost:${PORT}`);
});
