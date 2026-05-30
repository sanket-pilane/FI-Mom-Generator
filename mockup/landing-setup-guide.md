# Meeting360 Mockup Page - Landing & Integration Guide

This directory contains a high-fidelity, fully interactive single-page mockup of **Meeting360** (the FI MOM Generator). This mockup is designed to be hosted directly on your company's website or showcased to clients and stakeholders.

## 🚀 What This Mockup Does
The mockup simulates the actual Tauri-based desktop application experience inside any web browser with **zero dependencies**. It is highly styled with dark-mode glassmorphism, dynamic gradients, responsive grids, and micro-animations.

### Key Interactive Simulations Included:
1. **🎙️ Live Recording Simulator**: Shows real-time audio wave calculations, voice diaries, and highlights the **Gemini 3-Pass Speech Repair** which automatically translates and corrects Hinglish conversational speech to precise corporate English.
2. **📋 MOM Workspace Generator**: Walks through the 3-step AI flow:
   - *Step 1: Review & Structure* (repairing inputs).
   - *Step 2: Gap Q&A Analysis* (interactive form to resolve requirements omissions).
   - *Step 3: Document Preview & Export* (styled output with priority action items and metadata).
3. **🕸️ Meeting Threads Mindmap**: A custom draggable logical node canvas where users can drag chronological meetings around. Connection vectors dynamically recalculate and redraw on canvas adjustments.
4. **💬 Gemini Copilot Chat Widget**: Streams responses character-by-character and executes simulated app commands (`<<<COMMAND>>>{"action": "create_task", ...}<<<END>>>`) which dynamically interact with other tabs in real-time.
5. **📋 Operations Task Board**: Displays priority status indicators, assignees, and allows completing tasks dynamically.
6. **🎨 Application Theme Switcher**: Standardizes the mockup's CSS variables to switch live between *Cyberpunk Dark*, *Ocean Navy*, *Royal Purple*, and *Classic Light* themes.

---

## 🛠️ How to Deploy on Your Company Website

Since the file is completely self-contained (HTML5, Tailwind CSS via CDN, and Vanilla JS), you have three easy ways to integrate this onto your company's website:

### Option A: Upload as a Static Showcase Page (Recommended)
You can upload the `mockup` folder directly to your web server (e.g., Apache, Nginx, Vercel, Netlify, or GitHub Pages).
1. Rename `index.html` if you want a custom path (e.g., `meeting360-demo.html`).
2. Upload it to your server's public root.
3. Accessible at `https://yourcompany.com/meeting360-demo.html`.

### Option B: Embed in Your Existing Corporate CMS (WordPress, Webflow, etc.)
If your company website uses a website builder or CMS, you can embed the simulator inside a responsive `iframe`.
1. Host the `index.html` page using Vercel/GitHub Pages.
2. Insert an iframe block in your website editor:
   ```html
   <iframe 
     src="https://your-hosted-demo-link.com" 
     style="width: 100%; height: 750px; border: none; border-radius: 24px;" 
     allow="microphone"
     title="Meeting360 Interactive Simulator">
   </iframe>
   ```

### Option C: Integrate as a React Route
If your corporate site is built using React / Next.js, you can convert this mockup into a clean component:
1. Convert the HTML structure into JSX elements.
2. Import the `lucide-react` icons directly instead of using the script tag.
3. Map the active states (`activeTab`, `mockupTheme`, `recordingState`) to standard React `useState` hooks.

---

## 🎨 Theme & Branding Tailoring
To modify the branding to exactly match your corporate brand guidelines:
* **Brand Colors**: Update the `tailwind.config` block at the top of `index.html` (lines 32-47). Edit the hex values inside the `brand` palette.
* **Fonts**: Replace the Google Fonts links in the header and the `fontFamily` definition in Tailwind to match your site's typography (e.g., Montserrat, Inter, Roboto).
* **Company Logos**: Search for the text `Meeting360` or change the `M` logo avatar in the header to point to your corporate svg logo files.
