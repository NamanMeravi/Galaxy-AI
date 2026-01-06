// app/api/test-gemini/route.ts
import { NextResponse } from "next/server";
import { GoogleGenAI } from "@google/genai";

export async function GET() {
  try {
    console.log("API Key exists:", !!process.env.GEMINI_API_KEY);
    console.log("API Key prefix:", process.env.GEMINI_API_KEY?.substring(0, 10));

    const genAI = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY!,
    });

    const result = await genAI.models.generateContent({
      model: "gemini-2.5-flash",
      contents: [
        {
          role: "user",
          parts: [{ text: "Say hello" }],
        },
      ],
    });

    return NextResponse.json({
      success: true,
      output: result.text,
    });
  } catch (e: unknown) {
    console.error("Test error:", e);
    return NextResponse.json(
      { 
        error: e instanceof Error ? e.message : "Unknown error",
        stack: e instanceof Error ? e.stack : undefined,
      },
      { status: 500 }
    );
  }
}