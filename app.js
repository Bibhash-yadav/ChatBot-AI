// app.js - main app logic
import { auth, createUser, signInUser, signOutUser, resetPassword, guestSignIn,
         pushPrivateMessage, listenPrivateMessages, setTyping, listenTyping, uploadFile } from './firebase.js';

import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/9.22.2/firebase-auth.js";
import { ref, set } from "https://www.gstatic.com/firebasejs/9.22.2/firebase-database.js";

/* UI refs */
const signupCard = document.getElementById('signup-card');
const loginCard = document.getElementById('login-card');
const profileCard = document.getElementById('profile-card');

const signupName = document.getElementById('signup-name');
const signupEmail = document.getElementById('signup-email');
const signupPass = document.getElementById('signup-pass');
const btnSignup = document.getElementById('btn-signup');
const showLogin = document.getElementById('show-login');

const loginEmail = document.getElementById('login-email');
const loginPass = document.getElementById('login-pass');
const btnLogin = document.getElementById('btn-login');
const showSignup = document.getElementById('show-signup');
const btnReset = document.getElementById('btn-reset');

const avatar = document.getElementById('avatar');
const meName = document.getElementById('me-name');
const meEmail = document.getElementById('me-email');
const btnSignout = document.getElementById('btn-signout');

const messagesEl = document.getElementById('messages');
const msgInput = document.getElementById('msg-input');
const sendBtn = document.getElementById('send-btn');
const emojiBtn = document.getElementById('emoji-btn');
const emojiPicker = document.getElementById('emoji-picker');
const micBtn = document.getElementById('mic-btn');
const attachBtn = document.getElementById('attach-btn');
const fileInput = document.getElementById('fileInput');
const typingEl = document.getElementById('typing');
const welcomeEl = document.getElementById('welcome');
const ttsToggle = document.getElementById('ttsToggle');

const jokeBtn = document.getElementById('btn-joke');
const factBtn = document.getElementById('btn-fact');
const weatherCity = document.getElementById('weatherCity');
const weatherBtn = document.getElementById('btn-weather');

let currentUser = null;
let rendered = new Set();
let typingTimeout = null;

/* SIMPLE EMOJI LIST */
const EMOJIS = ["😀","😁","😂","🤣","😊","🙂","😉","😍","🤔","😴","😢","😡","👍","👎","🎉","🔥","🌟","❤️","🤖","🎧"];
function buildEmojiPicker(){
  emojiPicker.innerHTML = '';
  for(const e of EMOJIS){
    const b = document.createElement('button');
    b.textContent = e;
    b.addEventListener('click', ()=> { insertEmoji(e); emojiPicker.style.display='none'; });
    emojiPicker.appendChild(b);
  }
}
buildEmojiPicker();

/* Show login/signup toggle */
showLogin.addEventListener('click', ()=>{ signupCard.style.display='none'; loginCard.style.display='block'; });
showSignup.addEventListener('click', ()=>{ signupCard.style.display='block'; loginCard.style.display='none'; });

/* SIGNUP */
btnSignup.addEventListener('click', async ()=>{
  const name = signupName.value.trim();
  const email = signupEmail.value.trim();
  const pass = signupPass.value;
  if(!name || !email || pass.length < 6){ alert('Enter name, email and password >= 6'); return; }
  try{
    await createUser(name, email, pass);
    signupName.value=''; signupEmail.value=''; signupPass.value='';
  }catch(e){ console.error(e); alert('Signup error: '+ e.message); }
});

/* LOGIN */
btnLogin.addEventListener('click', async ()=>{
  const email = loginEmail.value.trim();
  const pass = loginPass.value;
  if(!email || !pass){ alert('Enter email & password'); return; }
  try{ await signInUser(email, pass); } catch(e){ console.error(e); alert('Login error: '+ e.message); }
});

/* RESET PASSWORD */
btnReset.addEventListener('click', async ()=>{
  const email = loginEmail.value.trim() || prompt('Enter email for password reset:');
  if(!email) return;
  try{ await resetPassword(email); alert('Reset link sent (if email exists).'); }
  catch(e){ alert('Reset failed: '+ e.message); }
});

/* SIGNOUT */
btnSignout.addEventListener('click', async ()=> { await signOutUser(); });

/* TYPING indicator */
msgInput.addEventListener('input', ()=>{
  if(!currentUser) return;
  setTyping(currentUser.uid, { name: currentUser.displayName || 'You', ts: Date.now() });
  clearTimeout(typingTimeout);
  typingTimeout = setTimeout(()=> setTyping(currentUser.uid, null), 2000);
});

/* Insert emoji */
function insertEmoji(e){
  msgInput.value = msgInput.value + e;
  msgInput.focus();
}
emojiBtn.addEventListener('click', ()=>{
  emojiPicker.style.display = emojiPicker.style.display === 'block' ? 'none' : 'block';
});

/* Click outside closes emoji picker */
document.addEventListener('click', (e)=>{
  if(e.target !== emojiBtn && !emojiPicker.contains(e.target)){
    emojiPicker.style.display = 'none';
  }
});

/* Attach files */
attachBtn.addEventListener('click', ()=> fileInput.click());
fileInput.addEventListener('change', ()=>{
  if(fileInput.files.length){
    msgInput.placeholder = `File ready: ${fileInput.files[0].name}`;
  }
});

/* Voice Recording */
let recorder = null, audioChunks = [];
micBtn.addEventListener('click', async ()=>{
  if(!currentUser) return alert('Sign in first');

  if(!recorder){
    try{
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      recorder = new MediaRecorder(stream);
      audioChunks = [];
      recorder.ondataavailable = e => audioChunks.push(e.data);

      recorder.onstop = async ()=>{
        const blob = new Blob(audioChunks, { type: 'audio/webm' });
        const file = new File([blob], `voice_${Date.now()}.webm`, { type: 'audio/webm' });
        const url = await uploadFile(`privateUploads/${currentUser.uid}/${file.name}`, file);

        await pushPrivateMessage(currentUser.uid, {
          text: "[Voice message]",
          file: { name: file.name, url },
          fromId: currentUser.uid,
          fromName: currentUser.displayName || 'You',
          ts: Date.now()
        });
      };

      recorder.start();
      micBtn.textContent = "⏺ Recording...";
    }catch(e){
      alert("Microphone blocked.");
    }
  } else {
    recorder.stop();
    recorder = null;
    micBtn.textContent = "🎤";
  }
});

/* SEND MESSAGE */
async function sendMessage(text, extra={}){
  if(!currentUser) return alert("Sign in first");

  const flags = detectFlags(text);
  const meta = { tone: detectTone(text).tone };

  await pushPrivateMessage(currentUser.uid, {
    text,
    fromId: currentUser.uid,
    fromName: currentUser.displayName || "You",
    ts: Date.now(),
    isBot: false,
    flags,
    meta,
    ...extra
  });

  // Abusive handling (SAFE, no insults)
  if(flags.abuse){
    await pushPrivateMessage(currentUser.uid, {
      text: "Your message was flagged as abusive. Please be respectful.",
      fromId: "system",
      fromName: "System",
      ts: Date.now(),
      isBot: true,
      flags: { abuse: true }
    });
    await pushPrivateMessage(currentUser.uid, {
      text: "I cannot respond to abusive messages.",
      fromId: "bot",
      fromName: "AI Assistant",
      ts: Date.now(),
      isBot: true,
      flags: { abuse: true }
    });
    return;
  }

  // Bot response
  setTimeout(async ()=>{
    const reply = await generateBotReply(text);
    const tone = detectTone(reply).tone;

    await pushPrivateMessage(currentUser.uid, {
      text: reply,
      fromId: "bot",
      fromName: "AI Assistant",
      ts: Date.now(),
      isBot: true,
      meta: { tone }
    });

    if(ttsToggle.checked) speak(reply);
  }, 500 + Math.random()*600);
}

/* SEND BUTTON */
sendBtn.addEventListener('click', async ()=>{
  const t = msgInput.value.trim();
  if(!t) return;
  await sendMessage(t);
  msgInput.value = "";
});
msgInput.addEventListener('keydown', (e)=>{
  if(e.key === "Enter") sendBtn.click();
});

/* LISTEN TO PRIVATE MESSAGES */
function startListening(uid){
  messagesEl.innerHTML = "";
  rendered.clear();

  listenPrivateMessages(uid, (id, data)=>{
    renderMessage(id, data);
  });

  listenTyping(uid, v=>{
    typingEl.textContent = v ? `${v.name} typing...` : "";
  });
}

/* RENDER MESSAGE BOX */
function renderMessage(id, m){
  if(rendered.has(id)) return;
  rendered.add(id);

  const box = document.createElement('div');
  box.className = "msg";
  if(m.fromId === currentUser.uid) box.classList.add("me");
  if(m.isBot) box.classList.add("bot");
  if(m.flags?.abuse) box.classList.add("highlight-abuse");
  if(m.flags?.spam) box.classList.add("highlight-spam");

  const meta = document.createElement('div');
  meta.className = "meta";
  meta.textContent = `${m.fromName} • ${new Date(m.ts).toLocaleTimeString()} • ${m.meta?.tone || ''}`;
  box.appendChild(meta);

  const body = document.createElement('div');
  if(m.file){
    const a = document.createElement('a');
    a.href = m.file.url;
    a.textContent = m.file.name;
    a.target = "_blank";
    body.appendChild(a);
  }
  const p = document.createElement('div');
  p.textContent = m.text;
  body.appendChild(p);

  box.appendChild(body);
  messagesEl.appendChild(box);
  messagesEl.scrollTop = messagesEl.scrollHeight;
}

/* FLAGS DETECTION */
function detectFlags(text){
  const t = text.toLowerCase();
  const abuseWords = ["fuck","shit","bitch","asshole","bastard","slut","dick","sex"];
  const abuse = abuseWords.some(w => t.includes(w));
  const spam = /https?:\/\/|www\.|CLICK HERE|BUY NOW/i.test(text);
  return { abuse, spam };
}

/* TONE ANALYSIS */
function detectTone(text){
  const pos = ["good","great","awesome","fine","amazing","nice","happy"];
  const neg = ["bad","sad","angry","terrible","hate","upset"];
  let score = 0;
  const t = text.toLowerCase();
  pos.forEach(p=>{ if(t.includes(p)) score++; });
  neg.forEach(n=>{ if(t.includes(n)) score--; });
  return { tone: score>0 ? "positive" : score<0 ? "negative" : "neutral" };
}

/* BASIC BOT RESPONSES */
const JOKES = ["Why did the computer break? Because it had too many bytes.", "Why do programmers love dark mode? Because light attracts bugs."];
const FACTS = ["Octopuses have 3 hearts.", "Bananas are berries, strawberries are not."];

async function generateBotReply(text){
  const t = text.toLowerCase();

  if(t.includes("good morning")) return "Good morning! Hope you're doing well.";
  if(t.includes("hello") || t.includes("hi")) return "Hello! How can I assist you?";
  if(t.includes("how are you")) return "I'm doing great! What about you?";
  if(t.includes("computer")) return "A computer is an electronic device that processes information.";
  if(t.includes("joke")) return JOKES[Math.floor(Math.random()*JOKES.length)];
  if(t.includes("fact")) return FACTS[Math.floor(Math.random()*FACTS.length)];

  const wMatch = t.match(/weather in ([a-z ,]+)/i);
  if(wMatch) return await getWeather(wMatch[1]);

  return `I heard: "${text}". Try saying "tell me a joke" or "weather in Delhi".`;
}

/* WEATHER API */
async function getWeather(city){
  try{
    const geo = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${city}&count=1`);
    const gj = await geo.json();
    if(!gj.results?.length) return `No such city: ${city}`;
    const loc = gj.results[0];

    const w = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${loc.latitude}&longitude=${loc.longitude}&current_weather=true`);
    const wj = await w.json();
    const cw = wj.current_weather;

    return `Weather in ${loc.name}: ${cw.temperature}°C, wind ${cw.windspeed} km/h`;
  }catch(e){
    return "Weather unavailable.";
  }
}

/* TEXT-TO-SPEECH */
function speak(text){
  const msg = new SpeechSynthesisUtterance(text);
  speechSynthesis.speak(msg);
}

/* Auth state */
onAuthStateChanged(auth, async (user)=>{
  currentUser = user;
  if(user){
    signupCard.style.display = 'none';
    loginCard.style.display = 'none';
    profileCard.style.display = 'block';

    msgInput.disabled = false;
    sendBtn.disabled = false;

    meName.textContent = user.displayName || "User";
    meEmail.textContent = user.email || "";

    avatar.textContent = (user.displayName || "U")[0].toUpperCase();
    welcomeEl.textContent = `Hello ${user.displayName || 'User'}, how can I help you?`;

    startListening(user.uid);

  } else {
    signupCard.style.display = 'block';
    loginCard.style.display = 'none';
    profileCard.style.display = 'none';

    msgInput.disabled = true;
    sendBtn.disabled = true;
    messagesEl.innerHTML = "";
    welcomeEl.textContent = "Sign in to start chatting.";
  }
});

/* Debug */
console.log("Fixed app.js loaded!");
