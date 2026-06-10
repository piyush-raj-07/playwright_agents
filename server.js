const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const path = require('path');
const fs = require('fs-extra');
const { v4: uuidv4 } = require('uuid');
const { exec } = require('child_process');
const Groq = require('groq-sdk');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*', methods: ['GET', 'POST'] }
});

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const groq = new Groq({
  apiKey: process.env.GROQ_API_KEY
});

const SCRIPTS_DIR = path.join(__dirname, 'generated_scripts');
fs.ensureDirSync(SCRIPTS_DIR);

// ─── Groq prompt builder ────────────────────────────────────────────────────
function buildSystemPrompt() {
  return `You are an expert Playwright automation engineer. Your job is to generate complete, executable Node.js Playwright scripts based on natural language task descriptions.

RULES:
1. Always generate COMPLETE, self-contained Node.js scripts using CommonJS (require syntax).
2. Always use headless: false so the browser is visible during execution.
3. Include proper error handling with try/catch blocks.
4. Add meaningful comments explaining each step.
5. Use page.waitForSelector() or page.waitForLoadState() to handle async loading.
6. Add appropriate delays with page.waitForTimeout() when needed (500-2000ms).
7. Always close the browser in a finally block.
8. Use ONLY these Playwright imports: const { chromium } = require('playwright');
9. DO NOT use TypeScript, import statements, or any other framework.
10. The script must be standalone and not require any additional setup.
11. Always navigate to the correct URL first.
12. Handle popups, cookie banners, or overlays that might block interaction.
13. Use page.screenshot() to capture results when appropriate.
14. Log progress with console.log() at each major step.
15. Return ONLY the JavaScript code, no markdown, no explanations outside the code.

SCRIPT TEMPLATE:
const { chromium } = require('playwright');

(async () => {
  let browser;
  try {
    browser = await chromium.launch({ headless: false, slowMo: 100 });
    const context = await browser.newContext({
      viewport: { width: 1280, height: 720 },
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
    });
    const page = await context.newPage();
    
    // Your automation steps here
    
    await page.screenshot({ path: 'result.png', fullPage: true });
    console.log('✅ Task completed successfully!');
  } catch (error) {
    console.error('❌ Error:', error.message);
    throw error;
  } finally {
    if (browser) await browser.close();
  }
})();`;
}

function buildRefinementPrompt(originalCode, errorMessage, attempt) {
  return `The following Playwright script failed with this error:

ERROR: ${errorMessage}

ORIGINAL SCRIPT:
\`\`\`javascript
${originalCode}
\`\`\`

Please fix the script. Common fixes:
- If element not found: use more flexible selectors or add longer waits
- If timeout: increase timeout values or wait for different conditions
- If navigation failed: check the URL or use goto with waitUntil option
- If click failed: scroll element into view first, or use force:true
- If selector invalid: use text-based selectors or aria labels

Attempt ${attempt} of 3. Return ONLY the fixed JavaScript code.`;
}

// ─── Code extraction ──────────────────────────────────────────────────────
function extractCode(response) {
  // Remove markdown code blocks if present
  let code = response.trim();
  if (code.includes('```javascript')) {
    code = code.split('```javascript')[1].split('```')[0].trim();
  } else if (code.includes('```js')) {
    code = code.split('```js')[1].split('```')[0].trim();
  } else if (code.includes('```')) {
    code = code.split('```')[1].split('```')[0].trim();
  }
  return code;
}

// ─── Script execution ─────────────────────────────────────────────────────
function executeScript(scriptPath, sessionId) {
  return new Promise((resolve, reject) => {
    const logs = [];
    const process = exec(`node "${scriptPath}"`, { timeout: 120000, cwd: SCRIPTS_DIR });

    process.stdout.on('data', (data) => {
      const msg = data.toString().trim();
      if (msg) {
        logs.push({ type: 'stdout', message: msg, time: new Date().toISOString() });
        io.to(sessionId).emit('log', { type: 'stdout', message: msg });
      }
    });

    process.stderr.on('data', (data) => {
      const msg = data.toString().trim();
      if (msg) {
        logs.push({ type: 'stderr', message: msg, time: new Date().toISOString() });
        io.to(sessionId).emit('log', { type: 'stderr', message: msg });
      }
    });

    process.on('close', (code) => {
      if (code === 0) {
        resolve({ success: true, logs, exitCode: code });
      } else {
        const errorLog = logs.filter(l => l.type === 'stderr').map(l => l.message).join('\n');
        reject({ success: false, logs, exitCode: code, error: errorLog || 'Script exited with non-zero code' });
      }
    });

    process.on('error', (err) => {
      reject({ success: false, logs, exitCode: -1, error: err.message });
    });
  });
}

// ─── Main agent logic ─────────────────────────────────────────────────────
async function runAgent(prompt, sessionId) {
  const taskId = uuidv4().slice(0, 8);
  
  const emit = (event, data) => io.to(sessionId).emit(event, { taskId, ...data });

  try {
    emit('status', { phase: 'analyzing', message: '🧠 Analyzing your task with Groq AI...' });

    // Step 1: Generate initial code
    const generateResponse = await groq.chat.completions.create({
      model: 'llama-3.3-70b-versatile',
      messages: [
        { role: 'system', content: buildSystemPrompt() },
        { role: 'user', content: `Generate a Playwright automation script for this task: ${prompt}` }
      ],
      temperature: 0.2,
      max_tokens: 4096
    });

    let generatedCode = extractCode(generateResponse.choices[0].message.content);
    
    emit('status', { phase: 'generated', message: '✨ Playwright code generated successfully!' });
    emit('code', { code: generatedCode, iteration: 1 });

    let scriptPath = path.join(SCRIPTS_DIR, `task_${taskId}.js`);
    await fs.writeFile(scriptPath, generatedCode);

    let lastError = null;
    let finalResult = null;

    // Step 2: Execute with up to 3 retry attempts
    for (let attempt = 1; attempt <= 3; attempt++) {
      emit('status', { 
        phase: 'executing', 
        message: `🚀 Executing script (attempt ${attempt}/3)...`,
        attempt 
      });

      try {
        const result = await executeScript(scriptPath, sessionId);
        finalResult = result;
        emit('status', { phase: 'success', message: '✅ Task completed successfully!' });
        emit('complete', { success: true, logs: result.logs, attempts: attempt, code: generatedCode });
        return;
      } catch (execError) {
        lastError = execError.error;
        
        emit('status', { 
          phase: 'failed', 
          message: `❌ Attempt ${attempt} failed. ${attempt < 3 ? 'Refining code...' : 'Max retries reached.'}`,
          attempt 
        });
        emit('log', { type: 'error', message: `Execution failed: ${lastError}` });

        if (attempt < 3) {
          // Refine the code
          emit('status', { phase: 'refining', message: `🔧 Refining code with AI (attempt ${attempt + 1}/3)...` });
          
          const refineResponse = await groq.chat.completions.create({
            model: 'llama-3.3-70b-versatile',
            messages: [
              { role: 'system', content: buildSystemPrompt() },
              { role: 'user', content: buildRefinementPrompt(generatedCode, lastError, attempt + 1) }
            ],
            temperature: 0.3,
            max_tokens: 4096
          });

          generatedCode = extractCode(refineResponse.choices[0].message.content);
          emit('code', { code: generatedCode, iteration: attempt + 1 });
          
          scriptPath = path.join(SCRIPTS_DIR, `task_${taskId}_v${attempt + 1}.js`);
          await fs.writeFile(scriptPath, generatedCode);
        }
      }
    }

    // All attempts failed
    emit('complete', { 
      success: false, 
      error: lastError,
      message: 'Task failed after 3 attempts. Please refine your prompt.',
      code: generatedCode
    });

  } catch (err) {
    emit('status', { phase: 'error', message: `💥 Unexpected error: ${err.message}` });
    emit('complete', { success: false, error: err.message });
  }
}

// ─── Socket.IO connection ─────────────────────────────────────────────────
io.on('connection', (socket) => {
  console.log(`Client connected: ${socket.id}`);

  socket.on('run_task', async ({ prompt }) => {
    if (!prompt?.trim()) {
      socket.emit('error', { message: 'Please provide a task description.' });
      return;
    }
    await runAgent(prompt.trim(), socket.id);
  });

  socket.on('disconnect', () => {
    console.log(`Client disconnected: ${socket.id}`);
  });
});

// ─── API Routes ────────────────────────────────────────────────────────────
app.get('/api/scripts', async (req, res) => {
  try {
    const files = await fs.readdir(SCRIPTS_DIR);
    const scripts = files
      .filter(f => f.endsWith('.js'))
      .map(f => ({ name: f, path: path.join(SCRIPTS_DIR, f) }));
    res.json(scripts);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/scripts/:name', async (req, res) => {
  try {
    const filePath = path.join(SCRIPTS_DIR, req.params.name);
    const content = await fs.readFile(filePath, 'utf-8');
    res.json({ content });
  } catch (err) {
    res.status(404).json({ error: 'Script not found' });
  }
});

app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// ─── Start server ──────────────────────────────────────────────────────────
const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`\n🤖 AI Playwright Agent running at http://localhost:${PORT}\n`);
});
