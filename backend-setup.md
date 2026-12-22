# Nova AI Chat - Backend Setup Guide

This widget is designed to talk to a local or hosted LLM. By default, if the backend is unreachable, it falls back to a stub response.

## Option 1: Local LLM (Recommended)
You can run a powerful open-source model (like Llama 3, Mistral, etc.) locally on your machine and expose it via a simple HTTP endpoint.

### Using Python + Llama.cpp (Simple Server)
1. **Install Dependencies**:
   ```bash
   pip install flask llama-cpp-python
   ```
2. **Download a Model**:
   Download a GGUF model file (e.g., `mistral-7b-instruct-v0.2.Q4_K_M.gguf`) from Hugging Face.
3. **Run Server**:
   Create `server.py`:
   ```python
   from flask import Flask, request, jsonify
   from flask_cors import CORS
   from llama_cpp import Llama

   app = Flask(__name__)
   CORS(app) # Enable CORS for local development

   # Load your model (adjust path)
   llm = Llama(model_path="./mistral-7b-instruct.gguf", n_ctx=2048)

   @app.route('/api/ai', methods=['POST'])
   def complete():
       data = request.json
       messages = data.get('messages', [])
       
       # Convert messages to prompt format (Simplistic)
       # Ideally use the chat_format option in Llama or apply a template
       prompt = ""
       for m in messages:
           role = "User" if m['role'] == 'user' else "Assistant"
           prompt += f"{role}: {m['content']}\n"
       prompt += "Assistant: "

       output = llm(
           prompt, 
           max_tokens=200, 
           stop=["User:", "\nUser"], 
           echo=False
       )
       reply = output['choices'][0]['text'].strip()
       
       return jsonify({'reply': reply})

   if __name__ == '__main__':
       app.run(port=5000)
   ```
4. **Update Proxy**:
   Since the widget calls `/api/ai` (relative path), you'll need to either:
   - Run the frontend on the same port/server.
   - Or change `CONFIG.API_ENDPOINT` in `chat-widget.js` to `http://localhost:5000/api/ai`.

---

## Option 2: Hugging Face Inference API (Free Tier)
Use Hugging Face's free inference API. Note that this has rate limits and can be slow for cold models.

### Client-Side Modification
Modify `chat-widget.js`:

1. Get a [Hugging Face Token](https://huggingface.co/settings/tokens).
2. Update `fetchReply` in `chat-widget.js`:

```javascript
async fetchReply(history) {
    const HF_TOKEN = "your_hf_token_here";
    const MODEL_ID = "mistralai/Mistral-7B-Instruct-v0.2"; // or any other model
    const API_URL = `https://api-inference.huggingface.co/models/${MODEL_ID}`;

    // Format prompt mostly handled by the model or pass string
    // Many HF models expect a single string prompt
    const lastMsg = history[history.length - 1].text; 
    const payload = { inputs: `[INST] ${lastMsg} [/INST]` };

    const response = await fetch(API_URL, {
        method: "POST",
        headers: {
            "Authorization": `Bearer ${HF_TOKEN}`,
            "Content-Type": "application/json"
        },
        body: JSON.stringify(payload)
    });

    const result = await response.json();
    // HF usually returns [{ generated_text: "..." }]
    let reply = result[0]?.generated_text || "No reply";
    
    // Cleanup prompt from reply if necessary
    reply = reply.replace(payload.inputs, '').trim();

    return { 
        id: Date.now().toString(), 
        sender: 'bot', 
        text: reply, 
        timestamp: Date.now() 
    };
}
```

## Option 3: GPT4All (No Code GUI)
1. Download [GPT4All](https://gpt4all.io/).
2. Enable "Local Server" in Settings.
3. It exposes an OpenAI-compatible endpoint usually at `http://localhost:4891/v1`.
4. You would adapt the widget to call this URL.
