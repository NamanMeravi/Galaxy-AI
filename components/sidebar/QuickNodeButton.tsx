"use client";

import { LucideIcon } from "lucide-react";
import { useFlowStore } from "@/store/flowStore";

export default function QuickNodeButton({
  icon: Icon,
  label,
  type
}: {
  icon: LucideIcon;
  label: string;
  type: string;
}) {
  const addNode = useFlowStore((s) => s.addNode);

  return (
    <button
      onClick={() => addNode(type)}
      className="flex items-center gap-3 w-full px-3 py-2 rounded-lg bg-[#151A22] border border-neutral-800 hover:border-indigo-500 transition"
    >
      <Icon size={16} className="text-indigo-400" />
      <span className="text-sm text-white">{label}</span>
    </button>
  );
}
