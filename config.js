// WARNING: For production, do NOT expose API keys client-side.
// Move calls to a server and store secrets safely.
// For this prototype, we use the provided key directly.
window.GEMINI_API_KEY = "AIzaSyDjRTDKOCCMOJNYcrGbTpWxaQlEklzd06M";
// Some API versions require the "-latest" alias for generateContent.
window.GEMINI_MODEL = "gemini-1.5-flash-001"; // stable variant commonly enabled