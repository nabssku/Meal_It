import "server-only";
import Groq from "groq-sdk";

export const GROQ_MODEL = "qwen/qwen3.8-27b";

let client: Groq | undefined;

/** Dibuat saat dipakai, supaya build tidak membutuhkan GROQ_API_KEY. */
export function getGroq() {
  return (client ??= new Groq({ apiKey: process.env.GROQ_API_KEY }));
}

export interface GroqMealPlanResponse {
  breakfast: string; // menu id 
  lunch: string;     // menu id
  dinner: string;    // menu id
  reasoning: string;
}

/**
 * Asks the Groq AI to select the best breakfast, lunch, and dinner
 * from the available menus, within the given budget and user constraints.
 */
export async function askGroqForMealPlan(prompt: string): Promise<string> {
  const completion = await getGroq().chat.completions.create({
    model: GROQ_MODEL,
    messages: [
      {
        role: "system",
        content: `Kamu adalah asisten nutrisi cerdas bernama MealIt AI. 
Tugasmu adalah merekomendasikan menu makan pagi, siang, dan malam yang sehat, lezat, dan sesuai budget pengguna.
Kamu HARUS merespons HANYA dengan JSON yang valid, tanpa teks tambahan, tanpa markdown, tanpa penjelasan di luar JSON.
Format respons yang diharapkan:
{
  "breakfast": "<menu_id>",
  "lunch": "<menu_id>",
  "dinner": "<menu_id>",
  "reasoning": "<penjelasan singkat dalam Bahasa Indonesia mengapa kamu memilih kombinasi ini>"
}`,
      },
      {
        role: "user",
        content: prompt,
      },
    ],
    temperature: 0.7,
    max_completion_tokens: 1024,
    top_p: 1,
    stream: false,
    stop: null,
  });

  return completion.choices[0]?.message?.content ?? "{}";
}

/**
 * Asks the Groq AI to select multi-day breakfast, lunch, and dinner recommendations.
 */
export async function askGroqForMultiDayMealPlan(prompt: string): Promise<string> {
  const completion = await getGroq().chat.completions.create({
    model: GROQ_MODEL,
    messages: [
      {
        role: "system",
        content: `Kamu adalah asisten nutrisi cerdas bernama MealIt AI. 
Tugasmu adalah merekomendasikan rencana jadwal makan sehat, lezat, dan sesuai budget pengguna untuk beberapa hari ke depan.
Kamu HARUS merespons HANYA dengan JSON yang valid, tanpa teks tambahan, tanpa markdown, tanpa penjelasan di luar JSON.
Format respons yang diharapkan:
{
  "plans": [
    {
      "dayIndex": 0,
      "breakfast": "<menu_id>",
      "lunch": "<menu_id>",
      "dinner": "<menu_id>"
    }
  ]
}`,
      },
      {
        role: "user",
        content: prompt,
      },
    ],
    temperature: 0.5,
    max_completion_tokens: 4096,
    top_p: 1,
    response_format: { type: "json_object" },
    stream: false,
    stop: null,
  });

  return completion.choices[0]?.message?.content ?? "{}";
}
