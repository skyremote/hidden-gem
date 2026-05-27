import { Bot, Layers3, MonitorDot, Settings2, ShieldCheck, Sparkles } from "lucide-react";

export const productCopy = {
  chatName: "Trendbot Chat",
  chatDescription: "OpenAI-ready chatbot for hooks, briefs, validation, and content angles.",
  navigation: [
    { label: "Command", icon: MonitorDot, target: "command" },
    { label: "Sources", icon: Layers3, target: "sources" },
    { label: "Creator Studio", icon: Sparkles, target: "gem-lab" },
    { label: "Trendbot Chat", icon: Bot, target: "trendbot-chat" },
    { label: "Monitor", icon: ShieldCheck, target: "monitor" },
    { label: "Settings", icon: Settings2, target: "settings" },
  ],
};
