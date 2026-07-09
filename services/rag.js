import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load Knowledge Base
const kbPath = path.join(__dirname, '../data/interview_kb.json');
let kb = { guidelines: [], questions: [] };

try {
  const fileData = fs.readFileSync(kbPath, 'utf8');
  kb = JSON.parse(fileData);
} catch (error) {
  console.error("Failed to load interview knowledge base:", error);
}

/**
 * Tokenizes and cleans a text string.
 */
function tokenize(text) {
  if (!text) return [];
  return text
    .toLowerCase()
    .replace(/[^\w\s]/g, '')
    .split(/\s+/)
    .filter(word => word.length > 2); // Exclude very short words/stop words
}

/**
 * Calculates Term Frequency (TF) of a term in a document.
 */
function getTF(term, tokens) {
  const count = tokens.filter(t => t === term).length;
  return count / tokens.length;
}

/**
 * Simple TF-IDF / Term overlap document retrieval engine.
 * Ranks RAG documents based on query overlap.
 */
export function retrieveDocuments(query, category = null, limit = 3) {
  const queryTokens = tokenize(query);
  if (queryTokens.length === 0) {
    // Return default items if query is empty
    return kb.guidelines
      .filter(g => !category || g.category === category)
      .slice(0, limit);
  }

  // Filter guidelines by category if specified
  const docs = kb.guidelines.filter(g => !category || g.category === category);

  // Compute similarity score for each document
  const scoredDocs = docs.map(doc => {
    const docText = `${doc.title} ${doc.content} ${doc.category}`;
    const docTokens = tokenize(docText);
    
    let score = 0;
    queryTokens.forEach(term => {
      const tf = getTF(term, docTokens);
      if (tf > 0) {
        // Simple inverse document frequency simulation
        // Words that appear in fewer guidelines get a higher score
        const docCountWithTerm = docs.filter(d => 
          tokenize(`${d.title} ${d.content}`).includes(term)
        ).length;
        const idf = Math.log(docs.length / (1 + docCountWithTerm)) + 1;
        score += tf * idf;
      }
    });

    return { ...doc, score };
  });

  // Sort and return top matches
  return scoredDocs
    .filter(doc => doc.score > 0 || queryTokens.some(q => doc.title.toLowerCase().includes(q)))
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

/**
 * Retrieves questions tailored to a specific role and experience level.
 * Falls back to general questions if the role specific pool is small.
 */
export function getQuestionsForProfile(role, experience, limit = 5) {
  const allQuestions = kb.questions;
  
  // Clean role string
  const cleanRole = role.toLowerCase();
  const expLower = experience.toLowerCase();

  // Score questions based on matching criteria
  const scoredQuestions = allQuestions.map(q => {
    let score = 0;
    
    // Check role match
    const qRole = q.role.toLowerCase();
    if (qRole === cleanRole) {
      score += 10;
    } else if (cleanRole.includes(qRole) || qRole.includes(cleanRole)) {
      score += 5;
    } else if (qRole === "all roles") {
      score += 2;
    }

    // Check experience match
    const qExp = q.experience.toLowerCase();
    if (qExp === expLower) {
      score += 5;
    } else if (qExp === "all") {
      score += 3;
    }

    return { ...q, score };
  });

  // Sort by score (descending) and slice
  // If we don't have enough high-scoring questions, we just return the highest ranked ones
  return scoredQuestions
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(q => {
      // Strip score before returning
      const { score, ...cleanQ } = q;
      return cleanQ;
    });
}

/**
 * Basic resume parsing helper to extract skills and keywords.
 */
export function parseResumeText(text) {
  if (!text) return { skills: [], estimatedExp: 'Junior', keywords: [] };
  
  const tokens = tokenize(text);
  const commonSkills = [
    'javascript', 'python', 'react', 'node', 'express', 'sql', 'nosql', 'mongodb', 
    'postgres', 'aws', 'docker', 'kubernetes', 'java', 'html', 'css', 'typescript',
    'agile', 'scrum', 'analytics', 'figma', 'product management', 'ux', 'ui'
  ];

  const foundSkills = commonSkills.filter(skill => {
    if (skill.includes(' ')) {
      return text.toLowerCase().includes(skill);
    }
    return tokens.includes(skill);
  });

  // Estimate experience level based on keywords
  let expScore = 0;
  if (text.toLowerCase().includes('senior') || text.toLowerCase().includes('lead') || text.toLowerCase().includes('architect')) {
    expScore += 3;
  }
  if (text.toLowerCase().includes('years experience') || text.toLowerCase().includes('years of experience')) {
    const match = text.match(/(\d+)\+?\s*years?/i);
    if (match) {
      const years = parseInt(match[1]);
      if (years >= 8) expScore += 4;
      else if (years >= 4) expScore += 2;
    }
  }

  let estimatedExp = 'Junior';
  if (expScore >= 5) estimatedExp = 'Senior';
  else if (expScore >= 2) estimatedExp = 'Mid';

  return {
    skills: foundSkills,
    estimatedExp,
    rawLength: text.length
  };
}
