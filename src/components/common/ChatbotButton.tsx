import React, { useState, useRef, useEffect } from "react";
import {
  MessageSquare,
  X,
  Send,
  Bot,
  User,
  Sparkles,
  PhoneCall,
  Mail,
  ExternalLink,
  ChevronRight,
  RotateCcw,
} from "lucide-react";
import { Link } from "react-router-dom";
import { COMPANY_DATA } from "../../data/company";
import { useLanguage } from "../../context/LanguageContext";

interface ChatMessage {
  id: string;
  sender: "bot" | "user";
  text: string;
  timestamp: string;
  quickReplies?: { label: string; action: string }[];
  actionLink?: { label: string; url: string; isExternal?: boolean };
}

interface ChatbotButtonProps {
  isHidden?: boolean;
}

function renderInlineFormatting(text: string): React.ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-slate-900">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
      return (
        <code key={idx} className="px-1 py-0.5 rounded bg-slate-100 text-sky-800 font-mono text-[11px]">
          {part.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function StructuredBotMessage({ text }: { text: string }) {
  const lines = text.split(/\r?\n/);
  const blocks: React.ReactNode[] = [];
  let listItems: { type: "ul" | "ol"; items: string[] } | null = null;

  const flushList = (keyPrefix: string) => {
    if (!listItems) return;
    if (listItems.type === "ul") {
      blocks.push(
        <ul key={`${keyPrefix}-ul`} className="space-y-1 ps-1">
          {listItems.items.map((item, i) => (
            <li key={i} className="flex items-start gap-2 leading-relaxed">
              <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-[#ff5e00] shrink-0" />
              <span>{renderInlineFormatting(item)}</span>
            </li>
          ))}
        </ul>
      );
    } else {
      blocks.push(
        <ol key={`${keyPrefix}-ol`} className="space-y-1 ps-1">
          {listItems.items.map((item, i) => (
            <li key={i} className="flex items-start gap-1.5 leading-relaxed">
              <span className="font-semibold text-[#0052cc] shrink-0">{i + 1}.</span>
              <span>{renderInlineFormatting(item)}</span>
            </li>
          ))}
        </ol>
      );
    }
    listItems = null;
  };

  lines.forEach((rawLine, idx) => {
    const line = rawLine.trim();
    if (!line) {
      flushList(`l-${idx}`);
      return;
    }

    const headingMatch = line.match(/^#{1,4}\s+(.+)$/);
    if (headingMatch) {
      flushList(`l-${idx}`);
      blocks.push(
        <h4 key={`h-${idx}`} className="font-bold text-slate-900 text-xs sm:text-[13px] pt-1">
          {renderInlineFormatting(headingMatch[1])}
        </h4>
      );
      return;
    }

    if (/^\*\*[^*]+\*\*:?$/.test(line)) {
      flushList(`l-${idx}`);
      blocks.push(
        <h4 key={`bh-${idx}`} className="font-bold text-slate-900 text-xs sm:text-[13px] pt-1">
          {line.replace(/^\*\*|\*\*:?$/g, "")}
        </h4>
      );
      return;
    }

    const bulletMatch = line.match(/^[-*•]\s+(.+)$/);
    if (bulletMatch) {
      if (listItems && listItems.type !== "ul") flushList(`l-${idx}`);
      if (!listItems) listItems = { type: "ul", items: [] };
      listItems.items.push(bulletMatch[1]);
      return;
    }

    const olMatch = line.match(/^\d+\.\s+(.+)$/);
    if (olMatch) {
      if (listItems && listItems.type !== "ol") flushList(`l-${idx}`);
      if (!listItems) listItems = { type: "ol", items: [] };
      listItems.items.push(olMatch[1]);
      return;
    }

    flushList(`l-${idx}`);
    blocks.push(
      <p key={`p-${idx}`} className="leading-relaxed">
        {renderInlineFormatting(line)}
      </p>
    );
  });

  flushList("end");
  return <div className="space-y-1.5">{blocks}</div>;
}

export const ChatbotButton: React.FC<ChatbotButtonProps> = ({ isHidden = false }) => {
  const { language, formatPath } = useLanguage();
  const isAr = language === "ar";

  const [isOpen, setIsOpen] = useState(false);
  const [hasUnread, setHasUnread] = useState(true);
  const [inputValue, setInputValue] = useState("");
  const [isTyping, setIsTyping] = useState(false);
  const [sessionId, setSessionId] = useState<string>(() => {
    if (typeof window !== "undefined") {
      return window.sessionStorage.getItem("deysla_chat_session") || "";
    }
    return "";
  });
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const initialBotGreeting: ChatMessage = {
    id: "welcome-1",
    sender: "bot",
    text: isAr
      ? "أهلاً بك في ديسلا لتقنية المعلومات! 🚀 أنا المساعد الذكي، كيف يمكنني مساعدتك اليوم بخصوص الأجهزة، الحلول، أو عروض الأسعار؟"
      : "Welcome to DEYSLA IT Solutions! 🚀 I'm your virtual assistant. How can I assist you today with hardware supply, IT projects, or quote requests?",
    timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    quickReplies: isAr
      ? [
        { label: "📄 طلب تسعيرة (RFQ)", action: "rfq" },
        { label: "🏷️ العلامات التجارية والوكالات", action: "brands" },
        { label: "🛠️ الخدمات والشبكات", action: "services" },
        { label: "📞 التواصل المباشر", action: "contact" },
      ]
      : [
        { label: "📄 Request a Quote (RFQ)", action: "rfq" },
        { label: "🏷️ Partner Brands", action: "brands" },
        { label: "🛠️ Services & Solutions", action: "services" },
        { label: "📞 Contact DEYSLA", action: "contact" },
      ],
  };

  const [messages, setMessages] = useState<ChatMessage[]>([initialBotGreeting]);

  // Auto-scroll on new message
  useEffect(() => {
    if (isOpen) {
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, isOpen, isTyping]);

  if (isHidden) return null;

  const handleOpenChat = () => {
    setIsOpen(true);
    setHasUnread(false);
  };

  const generateBotResponse = async (userText: string, currentMessages: ChatMessage[]) => {
    const now = () => new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    setIsTyping(true);

    try {
      const history = currentMessages
        .filter((m) => m.id !== "welcome-1")
        .slice(-8)
        .map((m) => ({
          role: m.sender === "user" ? ("user" as const) : ("assistant" as const),
          content: m.text,
        }));

      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId: sessionId || undefined,
          message: userText,
          language,
          history,
        }),
      });

      const data = await res.json();

      if (data?.sessionId && typeof window !== "undefined") {
        setSessionId(data.sessionId);
        window.sessionStorage.setItem("deysla_chat_session", data.sessionId);
      }

      if (!res.ok || !data?.success) {
        throw new Error(data?.error || `HTTP ${res.status}`);
      }

      const reply: ChatMessage = {
        id: `bot-${Date.now()}`,
        sender: "bot",
        text: data.reply,
        timestamp: now(),
        actionLink: data.actionLink || undefined,
      };
      setMessages((prev) => [...prev, reply]);
    } catch (err: any) {
      const fallbackReply: ChatMessage = {
        id: `bot-${Date.now()}`,
        sender: "bot",
        text: isAr
          ? `عذراً، تعذر الاتصال بالمساعد الذكي حالياً (${err?.message || "خطأ في الاتصال"}). يمكنك التواصل معنا مباشرة عبر ${COMPANY_DATA.contact.email} أو ${COMPANY_DATA.contact.phone}.`
          : `Sorry, the AI assistant is temporarily unavailable (${err?.message || "connection error"}). You can reach our team directly at ${COMPANY_DATA.contact.email} or ${COMPANY_DATA.contact.phone}.`,
        timestamp: now(),
        actionLink: {
          label: isAr ? "صفحة اتصل بنا" : "Go to Contact Page",
          url: formatPath("/contact"),
        },
      };
      setMessages((prev) => [...prev, fallbackReply]);
    } finally {
      setIsTyping(false);
    }
  };

  const handleSendMessage = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmed = inputValue.trim();
    if (!trimmed || isTyping) return;

    const userMsg: ChatMessage = {
      id: `user-${Date.now()}`,
      sender: "user",
      text: trimmed,
      timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    };

    const nextMessages = [...messages, userMsg];
    setMessages(nextMessages);
    setInputValue("");
    void generateBotResponse(trimmed, messages);
  };

  const handleQuickReply = (_action: string, label: string) => {
    if (isTyping) return;
    const userMsg: ChatMessage = {
      id: `user-${Date.now()}`,
      sender: "user",
      text: label,
      timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    };
    const nextMessages = [...messages, userMsg];
    setMessages(nextMessages);
    void generateBotResponse(label, messages);
  };

  const handleResetChat = () => {
    setMessages([initialBotGreeting]);
    setSessionId("");
    if (typeof window !== "undefined") {
      window.sessionStorage.removeItem("deysla_chat_session");
    }
  };

  return (
    <>
      {/* Floating Trigger Button */}
      {!isOpen && (
        <button
          onClick={handleOpenChat}
          aria-label={isAr ? "افتح المساعد الذكي" : "Open DEYSLA Chatbot"}
          className="fixed bottom-4 end-4 sm:bottom-6 sm:end-6 z-40 flex items-center gap-2.5 px-4 py-3 rounded-full bg-gradient-to-r from-[#ff5e00] to-[#0052cc] text-white shadow-xl shadow-orange-500/25 hover:shadow-orange-500/40 hover:scale-105 active:scale-95 transition-all duration-300 focus:outline-hidden cursor-pointer group"
        >
          <div className="relative flex items-center justify-center">
            <Bot className="w-5 h-5 sm:w-6 sm:h-6 drop-shadow-xs" />
            {hasUnread && (
              <span className="absolute -top-1 -end-1 flex h-2.5 w-2.5">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-cyan-300 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-400"></span>
              </span>
            )}
          </div>
          <div className="text-start hidden sm:block">
            <span className="block text-xs font-bold leading-tight tracking-wide">
              {isAr ? "مساعد ديسلا الذكي" : "DEYSLA Assistant"}
            </span>
            <span className="block text-[10px] text-cyan-200/90 font-mono">
              {isAr ? "متصل الآن · 24/7" : "Online · 24/7"}
            </span>
          </div>
        </button>
      )}

      {/* Chat Window Modal */}
      {isOpen && (
        <div className="fixed bottom-3 end-3 sm:bottom-6 sm:end-6 z-50 w-[calc(100vw-1.5rem)] sm:w-96 max-h-[85vh] sm:max-h-[600px] h-[540px] bg-white rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden animate-in fade-in slide-in-from-bottom-4 duration-200 font-sans">
          {/* Chat Header */}
          <div className="px-4 py-3.5 bg-gradient-to-r from-[#ff5e00] to-[#0052cc] text-white flex items-center justify-between shadow-md shrink-0">
            <div className="flex items-center gap-3">
              <div className="relative w-9 h-9 rounded-full bg-white/20 backdrop-blur-md border border-white/30 flex items-center justify-center shadow-inner">
                <Bot className="w-5 h-5 text-white" />
                <span className="absolute bottom-0 end-0 w-2.5 h-2.5 rounded-full bg-emerald-400 border-2 border-slate-900" />
              </div>
              <div>
                <div className="flex items-center gap-1.5">
                  <h3 className="text-xs sm:text-sm font-bold tracking-tight">
                    {isAr ? "المساعد الذكي لديسلا" : "DEYSLA Virtual Assistant"}
                  </h3>
                  <Sparkles className="w-3 h-3 text-cyan-200" />
                </div>
                <p className="text-[10px] text-cyan-100 font-mono">
                  {isAr ? "استفسارات الأسعار والمنتجات والمشاريع" : "Hardware, RFQs & Enterprise Support"}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1">
              <button
                onClick={handleResetChat}
                title={isAr ? "إعادة تعيين المحادثة" : "Reset conversation"}
                className="p-1.5 rounded-lg text-white/80 hover:text-white hover:bg-white/10 transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => setIsOpen(false)}
                title={isAr ? "إغلاق" : "Close"}
                className="p-1.5 rounded-lg text-white/80 hover:text-white hover:bg-white/10 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Messages Scroll Area */}
          <div className="flex-1 overflow-y-auto p-4 space-y-3.5 bg-slate-50 text-xs sm:text-[13px]">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex gap-2.5 ${msg.sender === "user" ? "justify-end" : "justify-start"}`}
              >
                {msg.sender === "bot" && (
                  <div className="w-7 h-7 rounded-full bg-gradient-to-tr from-[#ff5e00] to-[#0052cc] text-white flex items-center justify-center shrink-0 mt-0.5 shadow-2xs">
                    <Bot className="w-4 h-4" />
                  </div>
                )}

                <div
                  className={`max-w-[82%] rounded-2xl p-3 shadow-xs space-y-2 ${msg.sender === "user"
                    ? "bg-gradient-to-r from-[#ff5e00] to-[#0052cc] text-white rounded-br-2xs"
                    : "bg-white border border-slate-200/90 text-slate-800 rounded-bl-2xs"
                    }`}
                >
                  {msg.sender === "bot" ? (
                    <StructuredBotMessage text={msg.text} />
                  ) : (
                    <p className="leading-relaxed whitespace-pre-line">{msg.text}</p>
                  )}

                  {/* Optional Action Link */}
                  {msg.actionLink && (
                    <div className="pt-1">
                      {msg.actionLink.isExternal ? (
                        <a
                          href={msg.actionLink.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-50 text-sky-700 hover:bg-sky-100 font-semibold text-xs border border-sky-200 transition-colors"
                        >
                          <span>{msg.actionLink.label}</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      ) : (
                        <Link
                          to={msg.actionLink.url}
                          onClick={() => setIsOpen(false)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-50 text-sky-700 hover:bg-sky-100 font-semibold text-xs border border-sky-200 transition-colors"
                        >
                          <span>{msg.actionLink.label}</span>
                          <ChevronRight className="w-3 h-3 rtl-flip" />
                        </Link>
                      )}
                    </div>
                  )}

                  {/* Optional Quick Reply Pills */}
                  {msg.quickReplies && msg.quickReplies.length > 0 && (
                    <div className="pt-1 flex flex-wrap gap-1.5">
                      {msg.quickReplies.map((qr) => (
                        <button
                          key={qr.action}
                          onClick={() => handleQuickReply(qr.action, qr.label)}
                          className="px-2.5 py-1 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 hover:text-slate-900 border border-slate-300/80 text-[11px] font-medium transition-colors text-start cursor-pointer active:scale-95"
                        >
                          {qr.label}
                        </button>
                      ))}
                    </div>
                  )}

                  <span
                    className={`block text-[9px] font-mono text-end ${msg.sender === "user" ? "text-white/70" : "text-slate-400"
                      }`}
                  >
                    {msg.timestamp}
                  </span>
                </div>

                {msg.sender === "user" && (
                  <div className="w-7 h-7 rounded-full bg-slate-200 text-slate-600 flex items-center justify-center shrink-0 mt-0.5">
                    <User className="w-4 h-4" />
                  </div>
                )}
              </div>
            ))}

            {isTyping && (
              <div className="flex gap-2.5 items-center">
                <div className="w-7 h-7 rounded-full bg-gradient-to-tr from-[#ff5e00] to-[#0052cc] text-white flex items-center justify-center shrink-0 shadow-2xs">
                  <Bot className="w-4 h-4" />
                </div>
                <div className="bg-white border border-slate-200 px-3 py-2 rounded-2xl rounded-bl-2xs flex items-center gap-1 shadow-2xs">
                  <span className="w-1.5 h-1.5 rounded-full bg-slate-400 animate-bounce" style={{ animationDelay: "0ms" }} />
                  <span className="w-1.5 h-1.5 rounded-full bg-slate-400 animate-bounce" style={{ animationDelay: "150ms" }} />
                  <span className="w-1.5 h-1.5 rounded-full bg-slate-400 animate-bounce" style={{ animationDelay: "300ms" }} />
                </div>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          {/* Quick Contact Bar */}
          <div className="px-3 py-2 bg-slate-100 border-t border-slate-200 flex items-center justify-between text-[11px] text-slate-600 shrink-0">
            <span className="text-[10px] text-slate-500 font-mono">
              {isAr ? "دعم مباشر:" : "Direct Channels:"}
            </span>
            <div className="flex items-center gap-3">
              <a
                href={`tel:${COMPANY_DATA.contact.phone}`}
                className="flex items-center gap-1 hover:text-sky-700 transition-colors"
                title={COMPANY_DATA.contact.phone}
              >
                <PhoneCall className="w-3 h-3 text-sky-600" />
                <span>{isAr ? "اتصال" : "Call"}</span>
              </a>
              <a
                href={`mailto:${COMPANY_DATA.contact.email}`}
                className="flex items-center gap-1 hover:text-sky-700 transition-colors"
                title={COMPANY_DATA.contact.email}
              >
                <Mail className="w-3 h-3 text-sky-600" />
                <span>{isAr ? "بريد" : "Email"}</span>
              </a>
            </div>
          </div>

          {/* Input Form */}
          <form
            onSubmit={handleSendMessage}
            className="p-2.5 bg-white border-t border-slate-200 flex items-center gap-2 shrink-0"
          >
            <input
              type="text"
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              placeholder={isAr ? "اكتب سؤالك هنا أو اطلب مساعدة..." : "Type your question or request..."}
              className="flex-1 bg-slate-50 text-slate-900 text-xs px-3.5 py-2.5 rounded-xl border border-slate-200 focus:outline-hidden focus:border-sky-500 focus:bg-white transition-colors"
              dir="auto"
            />
            <button
              type="submit"
              disabled={!inputValue.trim()}
              className="p-2.5 rounded-xl bg-gradient-to-r from-[#ff5e00] to-[#0052cc] text-white disabled:opacity-40 disabled:cursor-not-allowed hover:opacity-95 active:scale-95 transition-all cursor-pointer shadow-xs"
            >
              <Send className="w-4 h-4 rtl-flip" />
            </button>
          </form>
        </div>
      )}
    </>
  );
};
