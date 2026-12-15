(() => {
  const chat = document.getElementById("chat");
  const form = document.getElementById("chat-form");
  const input = document.getElementById("input");
  const sendBtn = document.getElementById("send");
  const emptyState = document.getElementById("empty-state");
  const newChatBtn = document.getElementById("new-chat-btn");
  const exportBtn = document.getElementById("export-btn");
  const themeBtn = document.getElementById("theme-btn");
  const sessionBadge = document.getElementById("session-badge");
  const charCount = document.getElementById("char-count");

  const THEME_STORAGE_KEY = "pdf-chatbot-theme";
  let sessionId = createSessionId();
  let isSending = false;
  let transcript = [];

  function createSessionId() {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return crypto.randomUUID();
    }
    return "session-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);
  }

  function updateSessionBadge() {
    const shortId = sessionId.slice(0, 6);
    sessionBadge.textContent = "Session #" + shortId;
    sessionBadge.title = "Active conversation session ID: " + sessionId;
  }

  function formatTime(date = new Date()) {
    return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  }

  function scrollToBottom() {
    chat.scrollTop = chat.scrollHeight;
  }

  function hideEmptyState() {
    if (emptyState && emptyState.parentElement === chat) {
      emptyState.remove();
    }
  }

  function showEmptyState() {
    if (emptyState && emptyState.parentElement !== chat) {
      chat.appendChild(emptyState);
    }
  }

  function updateExportState() {
    exportBtn.disabled = transcript.length === 0;
  }

  function resizeInput() {
    input.style.height = "auto";
    input.style.height = Math.min(input.scrollHeight, 150) + "px";

    const len = input.value.length;
    charCount.textContent = len > 120 ? `${len}` : "";
  }

  // Safely render inline **bold** and `code` spans using DOM nodes only
  function appendInlineFormatted(parent, text) {
    const pattern = /(\*\*[^*]+\*\*|`[^`]+`)/g;
    let lastIndex = 0;
    let match;

    while ((match = pattern.exec(text)) !== null) {
      if (match.index > lastIndex) {
        parent.appendChild(document.createTextNode(text.slice(lastIndex, match.index)));
      }

      const token = match[0];
      if (token.startsWith("**") && token.endsWith("**")) {
        const strong = document.createElement("strong");
        strong.textContent = token.slice(2, -2);
        parent.appendChild(strong);
      } else if (token.startsWith("`") && token.endsWith("`")) {
        const code = document.createElement("code");
        code.textContent = token.slice(1, -1);
        parent.appendChild(code);
      }

      lastIndex = pattern.lastIndex;
    }

    if (lastIndex < text.length) {
      parent.appendChild(document.createTextNode(text.slice(lastIndex)));
    }
  }

  // Safely render paragraphs and simple bullet/numbered lists without innerHTML
  function renderBotText(container, text) {
    container.textContent = "";
    const lines = String(text ?? "").replace(/\r\n/g, "\n").split("\n");

    let listEl = null;
    let listType = null;
    let paragraphLines = [];

    function flushParagraph() {
      if (paragraphLines.length === 0) return;
      const p = document.createElement("p");
      paragraphLines.forEach((line, idx) => {
        if (idx > 0) p.appendChild(document.createElement("br"));
        appendInlineFormatted(p, line);
      });
      container.appendChild(p);
      paragraphLines = [];
    }

    function flushList() {
      if (!listEl) return;
      container.appendChild(listEl);
      listEl = null;
      listType = null;
    }

    for (const rawLine of lines) {
      const trimmed = rawLine.trim();
      const bulletMatch = trimmed.match(/^[-*•]\s+(.+)$/);
      const numberedMatch = trimmed.match(/^\d+[.)]\s+(.+)$/);

      if (trimmed === "") {
        flushParagraph();
        flushList();
      } else if (bulletMatch) {
        flushParagraph();
        if (listType !== "ul") {
          flushList();
          listEl = document.createElement("ul");
          listType = "ul";
        }
        const li = document.createElement("li");
        appendInlineFormatted(li, bulletMatch[1]);
        listEl.appendChild(li);
      } else if (numberedMatch) {
        flushParagraph();
        if (listType !== "ol") {
          flushList();
          listEl = document.createElement("ol");
          listType = "ol";
        }
        const li = document.createElement("li");
        appendInlineFormatted(li, numberedMatch[1]);
        listEl.appendChild(li);
      } else {
        flushList();
        paragraphLines.push(rawLine);
      }
    }

    flushParagraph();
    flushList();

    if (!container.hasChildNodes()) {
      container.textContent = String(text ?? "");
    }
  }

  function createThinkingNode() {
    const wrap = document.createElement("span");
    wrap.className = "thinking-wrap";

    const dots = document.createElement("span");
    dots.className = "thinking-dots";
    dots.setAttribute("aria-hidden", "true");
    for (let i = 0; i < 3; i++) {
      dots.appendChild(document.createElement("span"));
    }

    const label = document.createElement("span");
    label.textContent = "Thinking...";

    wrap.appendChild(dots);
    wrap.appendChild(label);
    return wrap;
  }

  async function copyToClipboard(text, btn) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const temp = document.createElement("textarea");
        temp.value = text;
        temp.style.position = "fixed";
        temp.style.opacity = "0";
        document.body.appendChild(temp);
        temp.select();
        document.execCommand("copy");
        temp.remove();
      }

      const original = btn.textContent;
      btn.textContent = "Copied";
      btn.classList.add("copied");
      setTimeout(() => {
        btn.textContent = original;
        btn.classList.remove("copied");
      }, 1500);
    } catch {
      btn.textContent = "Failed";
      setTimeout(() => {
        btn.textContent = "Copy";
      }, 1500);
    }
  }

  function addMessage(text, who, options = {}) {
    hideEmptyState();

    const row = document.createElement("div");
    row.className = "msg-row " + who;

    const avatar = document.createElement("div");
    avatar.className = "msg-avatar";
    avatar.setAttribute("aria-hidden", "true");
    avatar.textContent = who === "user" ? "You" : "AI";

    const contentWrap = document.createElement("div");
    contentWrap.className = "msg-content-wrap";

    const bubble = document.createElement("div");
    bubble.className = "msg " + who;

    if (options.thinking) {
      bubble.appendChild(createThinkingNode());
    } else if (who === "bot") {
      renderBotText(bubble, text);
    } else {
      bubble.textContent = text;
    }

    const meta = document.createElement("div");
    meta.className = "msg-meta";

    const timeSpan = document.createElement("span");
    timeSpan.textContent = formatTime();
    meta.appendChild(timeSpan);

    contentWrap.appendChild(bubble);
    contentWrap.appendChild(meta);
    row.appendChild(avatar);
    row.appendChild(contentWrap);

    chat.appendChild(row);
    scrollToBottom();

    return { row, bubble, meta };
  }

  function attachBotActions(metaEl, text, retryPrompt = null) {
    const copyBtn = document.createElement("button");
    copyBtn.type = "button";
    copyBtn.className = "msg-action-btn";
    copyBtn.textContent = "Copy";
    copyBtn.addEventListener("click", () => copyToClipboard(text, copyBtn));
    metaEl.appendChild(copyBtn);

    if (retryPrompt) {
      const retryBtn = document.createElement("button");
      retryBtn.type = "button";
      retryBtn.className = "msg-action-btn";
      retryBtn.textContent = "Retry";
      retryBtn.addEventListener("click", () => {
        if (!isSending) {
          sendMessage(retryPrompt);
        }
      });
      metaEl.appendChild(retryBtn);
    }
  }

  async function sendMessage(overrideText = null) {
    if (isSending) return;

    const message = (overrideText !== null ? overrideText : input.value).trim();
    if (!message) return;

    isSending = true;
    sendBtn.disabled = true;

    addMessage(message, "user");
    transcript.push({ role: "User", text: message, time: formatTime() });
    updateExportState();

    if (overrideText === null) {
      input.value = "";
      resizeInput();
    }

    const reply = addMessage("", "bot", { thinking: true });

    try {
      const response = await fetch("/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: message, session_id: sessionId })
      });

      if (!response.ok) {
        throw new Error("Server error " + response.status);
      }

      const data = await response.json();
      const answerText = typeof data.answer === "string" ? data.answer : String(data.answer ?? "");

      renderBotText(reply.bubble, answerText);
      attachBotActions(reply.meta, answerText);
      transcript.push({ role: "Assistant", text: answerText, time: formatTime() });
      updateExportState();
    } catch (error) {
      const errText = "Error: " + error.message;
      reply.bubble.classList.add("is-error");
      reply.bubble.textContent = errText;
      attachBotActions(reply.meta, errText, message);
    } finally {
      isSending = false;
      sendBtn.disabled = false;
      scrollToBottom();
      input.focus();
    }
  }

  function startNewChat() {
    if (isSending) return;
    sessionId = createSessionId();
    updateSessionBadge();
    transcript = [];
    updateExportState();
    chat.textContent = "";
    showEmptyState();
    input.value = "";
    resizeInput();
    input.focus();
  }

  function exportTranscript() {
    if (transcript.length === 0) return;

    const lines = [
      "PDF Chatbot Transcript",
      "Session ID: " + sessionId,
      "Exported: " + new Date().toLocaleString(),
      "",
      "----------------------------------------",
      ""
    ];

    for (const item of transcript) {
      lines.push(`[${item.time}] ${item.role}:`);
      lines.push(item.text);
      lines.push("");
    }

    const blob = new Blob([lines.join("\n")], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `pdf-chat-${sessionId.slice(0, 6)}.txt`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  function initTheme() {
    let saved = null;
    try {
      saved = localStorage.getItem(THEME_STORAGE_KEY);
    } catch {
      saved = null;
    }
    const prefersDark = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
    const initial = saved === "dark" || saved === "light" ? saved : prefersDark ? "dark" : "light";
    document.documentElement.setAttribute("data-theme", initial);
  }

  function toggleTheme() {
    const current = document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
    const next = current === "dark" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", next);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // Ignore storage errors in restricted contexts
    }
  }

  // Event listeners
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    sendMessage();
  });

  input.addEventListener("input", resizeInput);

  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  });

  chat.addEventListener("click", (e) => {
    const chip = e.target.closest(".prompt-chip");
    if (!chip || isSending) return;
    const prompt = chip.getAttribute("data-prompt");
    if (prompt) {
      sendMessage(prompt);
    }
  });

  newChatBtn.addEventListener("click", startNewChat);
  exportBtn.addEventListener("click", exportTranscript);
  themeBtn.addEventListener("click", toggleTheme);

  // Initialize
  initTheme();
  updateSessionBadge();
  updateExportState();
  resizeInput();
  input.focus();
})();
