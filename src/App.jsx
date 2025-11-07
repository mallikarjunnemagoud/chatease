import React, { useState, useEffect, useRef } from 'react';
import { ref, push, set, onValue, serverTimestamp } from 'firebase/database';
// Make sure firebase.js is in the same src folder
import { db } from './firebase.js'; 
import './App.css';

// --- Configuration ---
//
// !!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!
// !! THIS LINE IS NOW FIXED
// !!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!
//
const GEMINI_API_KEY = import.meta.env.VITE_GEMINI_API_KEY;

// --- Firebase Setup ---
// We check if 'db' was successfully imported before creating a ref
let messagesRef;
if (db) {
  messagesRef = ref(db, 'messages');
} else {
  console.error("Firebase 'db' object is not available. Did src/firebase.js fail to initialize?");
  // We can show an alert here as well
  alert("CRITICAL ERROR: Firebase 'db' object is not available. Check src/firebase.js and your config.");
}

// The URL for the Gemini API
const geminiApiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-09-2025:generateContent?key=${GEMINI_API_KEY}`;
// The system prompt to tell the AI how to behave
const systemPrompt = "You are a friendly and helpful chat assistant named ChatEase. Keep your replies concise and conversational.";

function App() {
  const [user, setUser] = useState(null);
  const [messages, setMessages] = useState([]);
  const [newMessage, setNewMessage] = useState('');
  const [isLoading, setIsLoading] = useState(false); // For "is typing..."
  const [isConfigured, setIsConfigured] = useState(false); // To check config
  const messagesEndRef = useRef(null); // Ref to auto-scroll to bottom

  // --- Effect for Initial Login & Config Check ---
  useEffect(() => {
    // Check if Firebase is ready and Gemini key is filled
    if (db && GEMINI_API_KEY) {
      setIsConfigured(true);
      // We use setTimeout so the prompt doesn't block the page
      setTimeout(() => {
        const username = prompt('Welcome to ChatEase! Please enter your name:');
        setUser(username || 'Anonymous'); // Default if they cancel
      }, 10);
    }
    // The empty array [] means this runs only once
  }, []); 

  // --- Effect for Listening to Firebase Messages ---
  useEffect(() => {
    // Only listen if Firebase is configured
    if (!isConfigured) return;

    // onValue() listens for any changes at 'messagesRef'
    const unsubscribe = onValue(messagesRef, (snapshot) => {
      const data = snapshot.val();
      if (data) {
        // Convert Firebase object (keys) to an array
        const messagesArray = Object.entries(data).map(([id, message]) => ({
          id,
          ...message,
        }));
        setMessages(messagesArray);
      } else {
        setMessages([]); // No messages
      }
    });
    // Cleanup: This stops the listener when the app closes
    return () => unsubscribe();
  }, [isConfigured]); // This effect now depends on isConfigured

  // --- Effect for Auto-Scrolling ---
  // This runs every time the 'messages' array or 'isLoading' state changes
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isLoading]); // Scroll on new messages OR when loading starts

  // --- Helper Function: Save Message to Firebase ---
  const saveMessageToFirebase = (text, messageUser) => {
    if (!messagesRef) {
      console.error("Cannot save message: messagesRef is not initialized.");
      return;
    }
    const newMessageRef = push(messagesRef);
    set(newMessageRef, {
      user: messageUser,
      text: text,
      timestamp: serverTimestamp(),
    });
  };

  // --- Helper Function: Get AI Reply ---
  const getGeminiReply = async (userMessage) => {
    setIsLoading(true); // Show "typing..."
    
    let retries = 3;
    let delay = 1000;
    while (retries > 0) {
      try {
        const payload = {
          contents: [{ parts: [{ text: userMessage }] }],
          systemInstruction: {
            parts: [{ text: systemPrompt }]
          },
        };

        const response = await fetch(geminiApiUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });

        if (!response.ok) {
          if (response.status === 429 && retries > 1) {
            throw new Error('Rate limit exceeded, retrying...');
          }
          throw new Error(`API Error: ${response.status} ${response.statusText}`);
        }

        const result = await response.json();
        const aiText = result.candidates?.[0]?.content?.parts?.[0]?.text;

        if (aiText) {
          saveMessageToFirebase(aiText, 'ChatEase');
        } else {
          saveMessageToFirebase('I am not sure how to respond to that.', 'ChatEase');
        }
        break; 
      } catch (error) {
        console.error('Error fetching Gemini reply:', error);
        retries--;
        if (retries === 0) {
          saveMessageToFirebase('Sorry, I had trouble connecting after multiple attempts.', 'ChatEase');
        } else {
          await new Promise(res => setTimeout(res, delay));
          delay *= 2;
        }
      }
    }
    setIsLoading(false); // Hide "typing..."
  };

  // --- Main Function: Handle User Sending Message ---
  const handleSendMessage = (e) => {
    e.preventDefault(); 
    const messageText = newMessage.trim();

    if (messageText === '' || !user || !isConfigured) {
      return;
    }

    saveMessageToFirebase(messageText, user);
    setNewMessage('');
    getGeminiReply(messageText);
  };

  // --- Render ---

  // Show a config error if keys are missing
  // 
  // !!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!
  // !! THIS LINE IS NOW FIXED
  // !!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!
  //
  if (!isConfigured) {
    let errorMsg = "Configuring...";
    if (!db) {
      errorMsg = "Firebase config is missing or incorrect in .env.local.";
    } else if (!GEMINI_API_KEY) {
      errorMsg = "VITE_GEMINI_API_KEY is missing from .env.local.";
    }

    return (
      <div className="loadingScreen" style={{padding: '20px', textAlign: 'center'}}>
        <h1>Configuration Error</h1>
        <p style={{marginTop: '20px'}}>{errorMsg}</p>
        <p style={{marginTop: '20px'}}>Please check your .env.local file, restart your server, and clear your browser cache.</p>
      </div>
    );
  }

  // Show a loading screen until the user has entered their name
  if (!user) {
    return <div className="loadingScreen"><h1>Setting up your chat...</h1></div>;
  }

  return (
    <div className="container">
      <header className="header">
        <h1>ChatEase</h1>
        <span className="welcomeText">Welcome, {user}!</span>
      </header>

      <div className="chatWindow">
        {messages.map((msg) => (
          <div
            key={msg.id}
            className={`message ${
              msg.user === user ? 'message-sent' : 'message-received'
            }`}
          >
            <strong>{msg.user === user ? 'You' : msg.user}:</strong> {msg.text}
          </div>
        ))}

        {isLoading && (
          <div className="message message-received">
            <strong>ChatEase:</strong> <em>typing...</em>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      <form onSubmit={handleSendMessage} className="inputForm">
        <input
          type="text"
          value={newMessage}
          onChange={(e) => setNewMessage(e.target.value)}
          placeholder="Type your message..."
          className="inputField"
          disabled={isLoading} 
        />
        <button type="submit" className="sendButton" disabled={isLoading}>
          {isLoading ? '...' : 'Send'}
        </button>
      </form>
    </div>
  );
}

export default App;