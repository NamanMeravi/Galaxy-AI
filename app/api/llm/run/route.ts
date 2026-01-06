// app/api/llm/run/route.ts
import { NextResponse } from "next/server";
import { genAI } from "@/lib/gemini";
import { runLLMSchema } from "@/lib/zodSchema";
import type { Part } from "@google/genai";
import { ZodError } from "zod";

interface LLMRequestBody {
  model: string;
  system_prompt?: string;
  user_message: string;
  images?: string[];
}

interface GoogleAPIError {
  error?: {
    status?: string;
    message?: string;
    code?: number;
    details?: Array<{
      "@type": string;
      retryDelay?: string;
      quotaDimensions?: {
        model?: string;
      };
    }>;
  };
}

interface RetryInfo {
  "@type": string;
  retryDelay?: string;
}

interface GeminiResultCandidate {
  content: {
    parts: Array<{
      inlineData?: {
        mimeType: string;
        data: string;
      };
    }>;
  };
}

interface GeminiResultWithCandidates {
  candidates?: GeminiResultCandidate[];
  images?: Array<{
    mimeType?: string;
    data: string;
  }>;
}

let lastRequestTime = 0;
const MIN_REQUEST_INTERVAL = 2000;

export async function POST(req: Request) {
  let body: LLMRequestBody | null = null; // Declare body outside try block
  
  try {
    const now = Date.now();
    const timeSinceLastRequest = now - lastRequestTime;
    
    if (timeSinceLastRequest < MIN_REQUEST_INTERVAL) {
      const waitTime = MIN_REQUEST_INTERVAL - timeSinceLastRequest;
      console.log(`⏳ Waiting ${waitTime}ms for rate limit`);
      await new Promise(resolve => setTimeout(resolve, waitTime));
    }
    
    lastRequestTime = Date.now();

    body = runLLMSchema.parse(await req.json());
    
    console.log("📝 Request body:", {
      model: body.model,
      hasSystemPrompt: !!body.system_prompt,
      userMessageLength: body.user_message.length,
      imageCount: body.images?.length || 0,
    });

    const parts: Part[] = [];

    if (body.system_prompt) {
      parts.push({ text: body.system_prompt });
    }

    parts.push({ text: body.user_message });

    if (body.images?.length) {
      for (const imageDataUrl of body.images) {
        const match = imageDataUrl.match(/^data:(.+);base64,(.+)$/);
        if (!match) {
          console.warn("⚠️ Invalid image format, skipping");
          continue;
        }

        const [, mimeType, data] = match;
        console.log(`🖼️ Adding image: ${mimeType}, size: ${data.length} chars`);

        parts.push({
          inlineData: {
            mimeType,
            data,
          },
        });
      }
    }

    console.log(`🚀 Calling Gemini API with model: ${body.model}`);
    console.log(`📦 Parts count: ${parts.length}`);

    const result = await genAI.models.generateContent({
      model: body.model,
      contents: [
        {
          role: "user",
          parts,
        },
      ],
    });

    // Extract text output - use result.text directly (this should be the first/only response)
    let outputText: string | undefined;
    let outputImage: string | undefined;
    let outputType: "text" | "image" | "both" = "text";

    // Get text from result.text (direct property) - this is already the first response
    if (result.text) {
      outputText = result.text;
      console.log(`✅ Text extracted: ${outputText.length} chars`);
    }

    // Extract image output (for image generation models)
    // Only get the FIRST image from the FIRST candidate
    const geminiResult = result as GeminiResultWithCandidates;
    if (geminiResult.candidates?.[0]?.content?.parts) {
      const parts = geminiResult.candidates[0].content.parts;
      // Only process the first part that has an image
      for (const part of parts) {
        if (part.inlineData) {
          const { mimeType, data } = part.inlineData;
          outputImage = `data:${mimeType};base64,${data}`;
          outputType = outputText ? "both" : "image";
          console.log(`🖼️ Generated image found: ${mimeType}, size: ${data.length} chars`);
          break; // Only take the first image
        }
      }
    }

    // Also check if there are images in the response directly (fallback)
    // Only take the first image
    if (!outputImage && geminiResult.images) {
      const images = geminiResult.images;
      if (Array.isArray(images) && images.length > 0) {
        const firstImage = images[0]; // Only first image
        if (firstImage.data) {
          outputImage = `data:${firstImage.mimeType || "image/png"};base64,${firstImage.data}`;
          outputType = outputText ? "both" : "image";
          console.log(`🖼️ Image found in result.images (first image only)`);
        }
      }
    }

    console.log(`✅ Success! Text length: ${outputText?.length || 0}, Has image: ${!!outputImage}`);

    return NextResponse.json({
      output: outputText || "",
      outputImage: outputImage,
      outputType: outputType,
    });
  } catch (e: unknown) {
    console.error("❌ LLM API Error:", e);
    
    // Handle Zod validation errors
    if (e instanceof ZodError) {
      console.error("Zod validation errors:", e);
      return NextResponse.json(
        { error: "Invalid request format", details: e.cause },
        { status: 400 }
      );
    }
    
    if (e instanceof Error) {
      // Try to parse the error message as JSON (ApiError from Google SDK)
      let errorData: GoogleAPIError | null = null;
      try {
        errorData = JSON.parse(e.message);
      } catch {
        // Not JSON, use message as-is
      }

      // Check for quota/rate limit errors
      if (e.message.includes("quota") || e.message.includes("RESOURCE_EXHAUSTED") || errorData?.error?.status === "RESOURCE_EXHAUSTED") {
        const errorInfo = errorData?.error || {};
        const errorMessage = errorInfo.message || e.message;
        
        // Extract retry delay from error message or details
        let retryAfter: number | undefined;
        
        // Try to extract from RetryInfo
        if (errorInfo.details) {
          const retryInfo = errorInfo.details.find((d: RetryInfo) => d["@type"] === "type.googleapis.com/google.rpc.RetryInfo");
          if (retryInfo?.retryDelay) {
            // Parse "14s" or "14.5s" format
            const delayMatch = retryInfo.retryDelay.match(/(\d+\.?\d*)/);
            if (delayMatch) {
              retryAfter = Math.ceil(parseFloat(delayMatch[1]));
            }
          }
        }
        
        // Also try to extract from message text
        if (!retryAfter) {
          const messageMatch = errorMessage.match(/retry in ([\d.]+)s/i);
          if (messageMatch) {
            retryAfter = Math.ceil(parseFloat(messageMatch[1]));
          }
        }

        // Check if it's a free tier limitation
        const isFreeTierLimit = errorMessage.includes("free_tier") || errorMessage.includes("limit: 0");
        // Get model name from error details or parsed body
        const modelName = errorInfo.details?.[0]?.quotaDimensions?.model || 
                         errorInfo.details?.[0]?.quotaDimensions?.model || 
                         body?.model || 
                         "unknown";
        
        let userMessage = "API quota exceeded.";
        if (isFreeTierLimit) {
          userMessage = `The model "${modelName}" is not available on the free tier. Please use a different model (e.g., gemini-2.5-flash for text, or upgrade your plan for image generation).`;
        } else if (retryAfter) {
          userMessage = `API quota exceeded. Please retry in ${retryAfter} seconds.`;
        } else {
          userMessage = "API quota exceeded. Please wait a moment and try again.";
        }

        return NextResponse.json(
          { 
            error: userMessage,
            retryAfter,
            isFreeTierLimit,
            model: modelName,
          },
          { status: 429 }
        );
      }
      
      if (e.message.includes("fetch failed") || e.message.includes("ECONNREFUSED")) {
        return NextResponse.json(
          { 
            error: "Cannot connect to Gemini API. Please check your internet connection and API key.",
            details: e.message,
          },
          { status: 500 }
        );
      }
      
      if (e.message.includes("API key") || errorData?.error?.code === 401) {
        return NextResponse.json(
          { error: "Invalid API key. Please check your GEMINI_API_KEY in .env.local" },
          { status: 401 }
        );
      }
    }
    
    return NextResponse.json(
      { 
        error: e instanceof Error ? e.message : "Unknown error",
        type: e instanceof Error ? e.constructor.name : typeof e,
      },
      { status: 500 }
    );
  }
}