"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { Bot, MessageCircle, Send, X } from "lucide-react";

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
}

interface AssistantResponse {
  success: boolean;
  message?: string;
  data?: {
    reply: string;
  };
}

function isAssistantResponse(value: unknown): value is AssistantResponse {
  if (!value || typeof value !== "object") return false;
  const response = value as Record<string, unknown>;
  if (typeof response.success !== "boolean") return false;
  if (response.message !== undefined && typeof response.message !== "string") {
    return false;
  }
  if (response.data === undefined) return true;
  if (!response.data || typeof response.data !== "object") return false;
  return typeof (response.data as Record<string, unknown>).reply === "string";
}

function getFriendlyError(status: number, serverMessage?: string): string {
  if (status === 400) {
    return "I couldn't send that message. Please try shortening it.";
  }
  if (status === 401) {
    return "Your session has expired. Please sign in again.";
  }
  if (status === 403) {
    return serverMessage || "Enable AI Assistant Consent to use the assistant.";
  }
  if (status === 429) {
    return serverMessage || "Please wait a moment before sending another message.";
  }
  return "The assistant is temporarily unavailable. Please try again shortly.";
}

function getRecentConversation(messages: ChatMessage[]) {
  const recentMessages: Pick<ChatMessage, "role" | "content">[] = [];
  let totalCharacters = 0;

  for (const message of messages.slice(-8).reverse()) {
    const content =
      message.role === "assistant"
        ? message.content.slice(-4000)
        : message.content;
    if (totalCharacters + content.length > 10_000) break;
    recentMessages.unshift({ role: message.role, content });
    totalCharacters += content.length;
  }

  return recentMessages;
}

export function WellHerAssistantWidget() {
  const { data: session, status } = useSession();
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState("");
  const [requiresConsent, setRequiresConsent] = useState(false);
  const messagesContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = messagesContainerRef.current;
    if (container) container.scrollTop = container.scrollHeight;
  }, [messages, isSending, isOpen]);

  if (status !== "authenticated" || !session?.user) return null;

  const sendMessage = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const content = input.trim();
    if (!content || isSending) return;

    const userMessage: ChatMessage = {
      id: crypto.randomUUID(),
      role: "user",
      content,
    };
    const conversation = [...messages, userMessage];
    setMessages(conversation);
    setInput("");
    setError("");
    setIsSending(true);

    try {
      const response = await fetch("/api/wellher/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: getRecentConversation(conversation) }),
      });
      const rawResult: unknown = await response.json().catch(() => null);
      if (!isAssistantResponse(rawResult)) {
        setError(getFriendlyError(response.status));
        return;
      }
      const reply = rawResult.success ? rawResult.data?.reply : undefined;
      if (!response.ok || !reply) {
        setRequiresConsent(response.status === 403);
        setError(getFriendlyError(response.status, rawResult.message));
        return;
      }

      setRequiresConsent(false);
      setMessages((current) => [
        ...current,
        {
          id: crypto.randomUUID(),
          role: "assistant",
          content: reply,
        },
      ]);
    } catch {
      setError(
        "Couldn't connect to the assistant. Check your connection and try again."
      );
    } finally {
      setIsSending(false);
    }
  };

  return (
    <>
      {isOpen && (
        <>
          <button
            type="button"
            aria-label="Close WellHer Assistant and return to the page"
            onClick={() => setIsOpen(false)}
            className="fixed inset-0 z-40 cursor-default bg-black/45 backdrop-blur-xs"
          />
          <section
            aria-label="WellHer Assistant chat"
            className="fixed bottom-24 right-4 z-50 flex h-[min(36rem,calc(100dvh-8rem))] w-[min(24rem,calc(100vw-2rem))] flex-col overflow-hidden rounded-3xl border border-rose-100 bg-[#fffdfb] shadow-[0_24px_80px_rgba(53,35,55,0.24)] sm:right-6"
          >
            <header className="flex items-center justify-between bg-gradient-to-r from-[#594465] to-[#8b5878] px-5 py-4 text-white">
              <div className="flex items-center gap-3">
                <span className="grid h-10 w-10 place-items-center rounded-2xl bg-white/15">
                  <Bot aria-hidden="true" size={21} />
                </span>
                <div>
                  <h2 className="font-semibold leading-tight">WellHer Assistant</h2>
                  <p className="mt-1 text-xs text-white/75">
                    WellHer help &amp; wellness education
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close WellHer Assistant"
                onClick={() => setIsOpen(false)}
                className="rounded-full p-2 text-white/80 transition hover:bg-white/15 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
              >
                <X aria-hidden="true" size={19} />
              </button>
            </header>

            <div
              ref={messagesContainerRef}
              aria-live="polite"
              className="flex-1 space-y-4 overflow-y-auto bg-[#fbf7f5] px-4 py-5"
            >
              <div className="max-w-[88%] rounded-2xl rounded-tl-md border border-rose-100 bg-white px-4 py-3 text-sm leading-relaxed text-[#443c46] shadow-sm">
                Hi, I can help you find your way around WellHer or share general,
                non-diagnostic women&apos;s wellness information. What would you
                like to know?
              </div>
              {messages.map((message) => (
                <div
                  key={message.id}
                  className={`flex ${message.role === "user" ? "justify-end" : "justify-start"}`}
                >
                  <p
                    className={`max-w-[88%] whitespace-pre-wrap rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                      message.role === "user"
                        ? "rounded-br-md bg-[#72566f] text-white"
                        : "rounded-bl-md border border-rose-100 bg-white text-[#443c46] shadow-sm"
                    }`}
                  >
                    {message.content}
                  </p>
                </div>
              ))}
              {isSending && (
                <p className="w-fit rounded-2xl rounded-bl-md border border-rose-100 bg-white px-4 py-3 text-sm text-[#766d77]">
                  Thinking…
                </p>
              )}
              {error && (
                <div
                  role="alert"
                  className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-900"
                >
                  <p>{error}</p>
                  {requiresConsent && (
                    <Link
                      href="/complete-profile"
                      onClick={() => setIsOpen(false)}
                      className="mt-1 inline-block font-semibold underline underline-offset-2"
                    >
                      Manage AI Assistant Consent
                    </Link>
                  )}
                </div>
              )}
            </div>

            <div className="border-t border-rose-100 bg-white px-4 pb-4 pt-3">
              <p className="mb-2 text-[11px] leading-relaxed text-[#7d727e]">
                Messages are sent to Groq for replies and aren&apos;t saved by
                WellHer. AI Assistant Consent is required.{" "}
                <Link
                  href="/complete-profile"
                  onClick={() => setIsOpen(false)}
                  className="font-semibold text-[#72566f] underline underline-offset-2"
                >
                  Manage consent
                </Link>
              </p>
              <form onSubmit={sendMessage} className="flex items-end gap-2">
                <label className="sr-only" htmlFor="wellher-assistant-message">
                  Message WellHer Assistant
                </label>
                <textarea
                  id="wellher-assistant-message"
                  value={input}
                  onChange={(event) => setInput(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" && !event.shiftKey) {
                      event.preventDefault();
                      event.currentTarget.form?.requestSubmit();
                    }
                  }}
                  maxLength={1200}
                  rows={1}
                  placeholder="Ask a question..."
                  className="max-h-28 min-h-11 flex-1 resize-y rounded-2xl border border-rose-200 bg-[#fffdfb] px-4 py-3 text-sm text-[#443c46] outline-none transition placeholder:text-[#a69ba5] focus:border-[#9b718f] focus:ring-2 focus:ring-[#9b718f]/15"
                />
                <button
                  type="submit"
                  disabled={!input.trim() || isSending}
                  aria-label="Send message"
                  className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-[#72566f] text-white transition hover:bg-[#5f465f] disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <Send aria-hidden="true" size={17} />
                </button>
              </form>
            </div>
          </section>
        </>
      )}

      <button
        type="button"
        aria-label={isOpen ? "Close WellHer Assistant" : "Open WellHer Assistant"}
        aria-expanded={isOpen}
        onClick={() => setIsOpen((open) => !open)}
        className="fixed bottom-5 right-5 z-50 grid h-14 w-14 place-items-center rounded-full bg-gradient-to-br from-[#745976] to-[#9b6682] text-white shadow-[0_10px_30px_rgba(71,47,73,0.3)] transition hover:-translate-y-0.5 hover:shadow-[0_14px_36px_rgba(71,47,73,0.36)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#745976] sm:right-6"
      >
        {isOpen ? (
          <X aria-hidden="true" size={22} />
        ) : (
          <MessageCircle aria-hidden="true" size={23} />
        )}
      </button>
    </>
  );
}
