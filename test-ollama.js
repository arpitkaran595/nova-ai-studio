const fetch = require('node-fetch'); // Ensure node-fetch is available or use global fetch if node18+

async function testOllama() {
    const url = 'http://127.0.0.1:11434/api/tags';
    console.log(`Connecting to ${url}...`);
    try {
        const res = await fetch(url);
        if (res.ok) {
            const data = await res.json();
            console.log('SUCCESS: Ollama reached!');
            console.log('Models found:', data.models.map(m => m.name));
        } else {
            console.log(`FAILURE: Status ${res.status}`);
        }
    } catch (e) {
        console.error('ERROR:', e.message);
    }
}

testOllama();
