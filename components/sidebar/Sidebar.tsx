"use client";
import { useState } from "react";
import Link from "next/link";
import { Type, Image, Brain, Menu } from "lucide-react";
import QuickNodeButton from "./QuickNodeButton";

export default function Sidebar() {
  const [isOpen, setIsOpen] = useState(true);

  return (
    <aside className={`border-r border-neutral-800 bg-[#0F141B] p-4 transition-all duration-300 ${isOpen ? 'w-64' : 'w-12'}`}>
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="mb-6 text-white hover:text-indigo-400 transition"
      >
        <Menu size={16} />
      </button>

      {isOpen && (
        <>
          <Link href={'/'}>
            <h1 className="text-sm text-white font-semibold mb-6">Galaxy AI</h1>
          </Link>

          <div className="space-y-2">
            <QuickNodeButton icon={Type} label="Text" type="text" />
            <QuickNodeButton icon={Image} label="Image" type="image" />
            <QuickNodeButton icon={Brain} label="LLM" type="llm" />
          </div>
        </>
      )}
    </aside>
  );
}