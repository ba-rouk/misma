import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { getSupabaseConfig } from "../lib/supabase";
import { MismaIcon } from "./misma-icon";

type GuestMessage = { id: string; role: "user" | "ai"; text: string };

const OWNER_WHATSAPP_URL =
  "https://wa.me/250793607387?text=" +
  encodeURIComponent("Hello Misma, I would like to speak with a person.");

function WhatsAppIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M20.52 3.48A11.86 11.86 0 0 0 12.08 0C5.5 0 .15 5.35.15 11.93c0 2.1.55 4.15 1.6 5.96L.05 24l6.27-1.64a11.9 11.9 0 0 0 5.75 1.47h.01c6.58 0 11.93-5.35 11.93-11.93a11.86 11.86 0 0 0-3.49-8.42ZM12.08 21.8a9.9 9.9 0 0 1-5.04-1.38l-.36-.21-3.72.98.99-3.63-.24-.37a9.88 9.88 0 0 1-1.52-5.26c0-5.46 4.44-9.9 9.9-9.9a9.83 9.83 0 0 1 7.01 2.91 9.84 9.84 0 0 1 2.9 7.01c0 5.46-4.44 9.9-9.9 9.9Zm5.43-7.41c-.3-.15-1.77-.87-2.04-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.17-.17.2-.35.22-.65.07-.3-.15-1.26-.46-2.4-1.47-.89-.79-1.49-1.77-1.66-2.07-.17-.3-.02-.46.13-.61.13-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.02-.52-.07-.15-.67-1.62-.92-2.22-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.8.37-.27.3-1.04 1.02-1.04 2.49s1.07 2.89 1.22 3.09c.15.2 2.1 3.2 5.09 4.49.71.31 1.27.5 1.7.64.71.23 1.36.2 1.87.12.57-.08 1.77-.72 2.02-1.42.25-.7.25-1.3.17-1.42-.07-.12-.27-.2-.57-.35Z" />
    </svg>
  );
}

function HumanRequestIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <circle cx="12" cy="8" r="3.4" />
      <path d="M5 20a7 7 0 0 1 14 0M19 5v4m-2-2h4" />
    </svg>
  );
}

export function LandingChatWidget() {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [messages, setMessages] = useState<GuestMessage[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [humanRequestOpen, setHumanRequestOpen] = useState(false);
  const [humanRequestBusy, setHumanRequestBusy] = useState(false);
  const [humanRequestError, setHumanRequestError] = useState("");
  const [humanName, setHumanName] = useState("");
  const [humanEmail, setHumanEmail] = useState("");
  const [humanPhone, setHumanPhone] = useState("");
  const [humanReason, setHumanReason] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const humanNameRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open && !humanRequestOpen) inputRef.current?.focus();
    if (open && humanRequestOpen) humanNameRef.current?.focus();
  }, [open, humanRequestOpen]);

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [messages, busy]);

  const sendMessage = async () => {
    const text = draft.trim();
    if (!text || busy || humanRequestBusy) return;
    const config = getSupabaseConfig();
    if (!config) {
      setError("The Misma preview is not configured yet. Please try again later.");
      return;
    }
    const userMessage: GuestMessage = { id: `guest-user-${Date.now()}`, role: "user", text };
    setMessages((current) => [...current, userMessage]);
    setDraft("");
    setError("");
    setBusy(true);
    try {
      const response = await fetch(`${config.url.replace(/\/$/, "")}/functions/v1/misma-chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json", apikey: config.publishableKey },
        body: JSON.stringify({
          publicDemo: true,
          action: "chat",
          message: text,
          history: messages.slice(-8).map((item) => ({ role: item.role === "ai" ? "model" : "user", text: item.text })),
        }),
      });
      const result = await response.json() as { aiMessage?: { text?: string }; error?: string };
      if (!response.ok || typeof result.aiMessage?.text !== "string") {
        throw new Error(result.error || "Misma could not reply right now.");
      }
      setMessages((current) => [...current, {
        id: `guest-ai-${Date.now()}`,
        role: "ai",
        text: result.aiMessage!.text!,
      }]);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not connect to Misma.");
    } finally {
      setBusy(false);
    }
  };

  const submitHumanRequest = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (humanRequestBusy) return;
    const name = humanName.trim();
    const email = humanEmail.trim();
    const phone = humanPhone.trim();
    const reason = humanReason.trim();
    if (!name) {
      setHumanRequestError("Please enter your name.");
      return;
    }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      setHumanRequestError("Enter a valid email address or leave it blank.");
      return;
    }
    const config = getSupabaseConfig();
    if (!config) {
      setHumanRequestError("The Misma contact service is not configured yet. Please try again later.");
      return;
    }

    setHumanRequestError("");
    setHumanRequestBusy(true);
    try {
      const response = await fetch(`${config.url.replace(/\/$/, "")}/functions/v1/misma-feedback`, {
        method: "POST",
        headers: { "Content-Type": "application/json", apikey: config.publishableKey },
        body: JSON.stringify({
          action: "human-request",
          name,
          email,
          phone,
          reason,
          source: "Misma landing page Ask Misma",
          website: window.location.origin + window.location.pathname,
        }),
      });
      const result = await response.json() as { sent?: boolean; error?: string };
      if (!response.ok || result.sent !== true) {
        throw new Error(result.error || "Your request could not be sent. Please try again.");
      }
      setMessages((current) => [...current, {
        id: `guest-handoff-${Date.now()}`,
        role: "ai",
        text: "Thank you, " + name + ". Your request has been sent to the Misma owner. You will be contacted using the details you provided.",
      }]);
      setHumanName("");
      setHumanEmail("");
      setHumanPhone("");
      setHumanReason("");
      setHumanRequestOpen(false);
    } catch (cause) {
      setHumanRequestError(cause instanceof Error ? cause.message : "Your request could not be sent. Please try again.");
    } finally {
      setHumanRequestBusy(false);
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void sendMessage();
    }
  };

  return (
    <div className="misma-guest-widget">
      {open && (
        <section className="misma-guest-panel" aria-label="Chat with Misma">
          <header className="misma-guest-header">
            <div className="misma-guest-heading">
              <strong>Misma</strong>
              <span>Business assistant</span>
            </div>
            <a
              className="misma-guest-whatsapp"
              href={OWNER_WHATSAPP_URL}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Chat with the Misma owner on WhatsApp"
              title="Chat on WhatsApp"
            >
              <WhatsAppIcon />
            </a>
            <button
              type="button"
              className="misma-guest-human"
              onClick={() => { setHumanRequestOpen((value) => !value); setHumanRequestError(""); }}
              aria-label={humanRequestOpen ? "Close human request form" : "Request a human"}
              aria-expanded={humanRequestOpen}
              title="Speak with a person"
            >
              <HumanRequestIcon />
            </button>
            <button type="button" className="misma-guest-close" onClick={() => setOpen(false)} aria-label="Close chat" title="Close">×</button>
          </header>
          <div className="misma-guest-messages" ref={scrollRef} aria-live="polite">
            {messages.length === 0 ? (
              <div className="misma-guest-welcome">
                <div className="misma-guest-welcome-icon"><MismaIcon size={22} /></div>
                <h3>Hello! I am Misma.</h3>
                <p>How can I help you today? Explore what Misma can do for your business.</p>
                <div className="misma-guest-prompts">
                  {["What can Misma do for my business?", "How does the AI learn about my products?", "Can I try Misma?"].map((prompt) => (
                    <button type="button" key={prompt} onClick={() => { setDraft(prompt); inputRef.current?.focus(); }}>{prompt}<span>↗</span></button>
                  ))}
                </div>
              </div>
            ) : messages.map((message) => (
              <div key={message.id} className={`misma-guest-message is-${message.role}`}>
                <div>{message.text}</div>
              </div>
            ))}
            {busy && (
              <div className="misma-guest-message is-ai">
                <div className="misma-guest-typing" role="status" aria-label="Misma is thinking"><i /><i /><i /></div>
              </div>
            )}
          </div>
          {humanRequestOpen && (
            <form className="misma-guest-handoff" onSubmit={(event) => void submitHumanRequest(event)}>
              <div className="misma-guest-handoff-heading">
                <strong>Speak with a person</strong>
                <p>Leave your details and the Misma owner will follow up with you.</p>
              </div>
              <input
                ref={humanNameRef}
                name="name"
                maxLength={120}
                value={humanName}
                onChange={(event) => setHumanName(event.target.value)}
                placeholder="Your name"
                autoComplete="name"
                required
              />
              <input
                name="email"
                type="email"
                maxLength={240}
                value={humanEmail}
                onChange={(event) => setHumanEmail(event.target.value)}
                placeholder="Email (optional)"
                autoComplete="email"
              />
              <input
                name="phone"
                type="tel"
                maxLength={80}
                value={humanPhone}
                onChange={(event) => setHumanPhone(event.target.value)}
                placeholder="Phone (optional)"
                autoComplete="tel"
              />
              <textarea
                name="reason"
                rows={2}
                maxLength={500}
                value={humanReason}
                onChange={(event) => setHumanReason(event.target.value)}
                placeholder="What would you like help with?"
              />
              {humanRequestError && <p className="misma-guest-error" role="alert">{humanRequestError}</p>}
              <button className="misma-guest-handoff-submit" type="submit" disabled={humanRequestBusy || !humanName.trim()}>
                {humanRequestBusy ? "Sending request…" : "Request a human"}
              </button>
            </form>
          )}
          {error && <p className="misma-guest-error" role="alert">{error}</p>}
          <div className="misma-guest-composer-wrap">
            <form className="misma-guest-composer" onSubmit={(event) => { event.preventDefault(); void sendMessage(); }}>
              <textarea
                ref={inputRef}
                rows={1}
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={onKeyDown}
                placeholder="Message Misma…"
                aria-label="Message Misma"
                maxLength={2000}
                disabled={busy || humanRequestBusy}
              />
              <button type="submit" disabled={!draft.trim() || busy || humanRequestBusy} aria-label="Send message" title="Send message">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5m-6 6 6-6 6 6" /></svg>
              </button>
            </form>
            <p className="misma-guest-privacy">Temporary guest preview. Chats are not saved to a Misma account.</p>
          </div>
        </section>
      )}
      <button
        type="button"
        className={`misma-guest-launcher${open ? " is-open" : ""}`}
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-label={open ? "Close Misma chat" : "Chat with Misma"}
      >
        {open ? "×" : (
          <>
            <MismaIcon size={28} className="misma-guest-launcher-logo" />
            <span className="misma-guest-launcher-label">Ask Misma</span>
          </>
        )}
      </button>
    </div>
  );
}
