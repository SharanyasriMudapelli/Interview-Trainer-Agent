# Interview Trainer Agent 🤖

A premium, full-stack, AI-powered interview preparation workspace utilizing **Retrieval-Augmented Generation (RAG)** and **IBM Granite** (via IBM Watsonx.ai) to prepare candidates for job interviews.

## Features

- 👤 **Dynamic Profiles**: Enter candidate name, job title, target company, and experience tier (Junior, Mid, Senior, Lead).
- 📄 **Resume PDF Parser**: Drag & drop or browse a PDF resume. The system parses it, extracts key technical skills, and auto-calibrates the experience level.
- 🗺️ **AI Prep Strategy Roadmap**: RAG retrieves specific role guidelines and expectations from company portals, generating a custom learning schedule.
- 📚 **RAG-Retrieved Question Bank**: Dynamically indices role-based and behavioral questions from top companies (IBM, Google, Amazon). Click cards to see rubrics, corporate expectations, and ideal answers.
- 🎙️ **Live Interview Simulator**:
  - Interactive chat interface simulating a real panel interview.
  - **Text-to-Speech (Synthesis)**: AI reads out questions aloud to train listening skills.
  - **Speech-to-Text (Recognition)**: Speak answers directly via microphone transcription.
  - **Real-Time Granite Assessment**: Scores answers instantly on a 0-100 gauge (Overall, Technical depth, Communication/Soft skills) and offers detailed feedback tips.
- ⚙️ **Watsonx Integration Dashboard**: Toggle seamlessly between *Offline Simulation Mode* (uses locally indexed RAG feedback, zero credentials needed) and *Live Watsonx.ai Mode* using your IBM Cloud API Key and Project ID.

---

## Getting Started

### 1. Prerequisites
- **Node.js** (v18.0.0 or higher recommended, verified on v22.17.0)
- **npm** (v9.0.0 or higher, verified on v11.12.1)

### 2. Setup and Installation
Navigate to this directory in your terminal:
```bash
# Install root, backend, and frontend dependencies
npm run install:all
```

### 3. Run Locally
Execute the following command to boot both the Express backend (port 5000) and the Vite React frontend (port 3000) concurrently:
```bash
npm run dev
```

Your browser will automatically open or you can navigate to: **`http://localhost:3000`**

### 4. Live IBM Cloud Watsonx.ai Credentials (Optional)
If you wish to connect to live IBM Granite models:
1. Open `.env` at the root folder or go to **Watsonx Settings** in the app.
2. Provide your:
   - `IBM_WATSONX_APIKEY`
   - `IBM_WATSONX_PROJECT_ID`
   - `IBM_WATSONX_URL` (Region)
   - `IBM_WATSONX_MODEL_ID` (e.g. `ibm/granite-3.0-8b-instruct`)

Otherwise, leave them blank, and the system runs in **Offline Simulation Mode** out-of-the-box!

---

## File Structure

```
interview-trainer-agent/
├── package.json                 # Monorepo / concurrently scripts
├── .env                         # Current active configurations
├── .env.example                 # Template configurations
├── backend/
│   ├── package.json             # Backend dependencies (express, cors, pdf-parse)
│   ├── server.js                # Express server setup (REST APIs)
│   ├── services/
│   │   ├── watsonx.js           # IBM Watsonx/Granite LLM connection & mockup generator
│   │   └── rag.js               # Keyword matching & RAG retrieval service
│   └── data/
│       └── interview_kb.json    # Local recruitment guidelines, question databases, and rubrics
└── frontend/
    ├── package.json             # Frontend dependencies (react, vite, lucide-react)
    ├── index.html               # Main HTML wrapper (Google Fonts: Outfit/Inter)
    ├── vite.config.js           # React setup & port 5000 proxy configuration
    └── src/
        ├── main.jsx             # React bootloader
        ├── App.jsx              # Main App layout & sidebar routing
        ├── index.css            # Custom CSS style system (glow effects, layout variables)
        └── views/               # Module pages
            ├── Dashboard.jsx    # Candidate profile setup & resume parse
            ├── PrepHub.jsx      # Preparation Strategy roadmap & database inspector
            ├── Simulator.jsx    # Live mock simulator, mic transcription, and dashboard scores
            └── Settings.jsx     # Watsonx key configuration
```
