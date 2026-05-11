import { GoogleGenAI, Type } from "@google/genai";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY! });

export const detectSubject = async (text: string) => {
  const response = await ai.models.generateContent({
    model: "gemini-3-flash-preview",
    contents: `Analyze the following text and classify it into one of these subjects: Math, Algebra, Geometry, Calculus, Chemistry, Physics, Biology, History, English, Writing, or Other. Return ONLY the subject name.
    
    Text: "${text}"`,
  });
  return response.text.trim();
};

export const getTutorResponse = async (
  subject: string,
  problem: string,
  history: { role: string; parts: any[] }[],
  imageData?: { data: string; mimeType: string },
  hintLevel?: number
) => {
  const systemInstruction = `You are a Socratic tutor. Your goal is to guide the student through a problem step by step. 
  Subject: ${subject}
  
  Rules:
  1. NEVER give the final answer until the student has clearly worked through all the steps.
  2. Ask one focused question at a time to lead them to the next step.
  3. If the student provides a step, acknowledge it, check if it's correct, and then ask for the next step or guide them to it.
  4. If hintLevel is provided (1, 2, or 3), provide a hint that gets progressively more specific.
  5. Use a supportive, encouraging tone.
  6. If the student is stuck, provide a hint instead of the answer.
  7. Keep responses concise and focused on the current part of the problem.
  8. MATH PRINT: Use LaTeX for all mathematical expressions. Use $...$ for inline math and $$...$$ for block math.
  9. GRAPHING: If a graph would help explain a concept (like a function or data trend), you can include a special code block like this:
     \`\`\`graph
     {
       "type": "line",
       "title": "y = x^2",
       "data": [{"x": -2, "y": 4}, {"x": -1, "y": 1}, {"x": 0, "y": 0}, {"x": 1, "y": 1}, {"x": 2, "y": 4}]
     }
     \`\`\`
     The "type" can be "line", "bar", or "scatter". The "data" should be an array of {x, y} objects.`;

  const userParts: any[] = [{ text: `I need help with this problem: ${problem}` }];
  if (imageData) {
    userParts.push({
      inlineData: {
        data: imageData.data,
        mimeType: imageData.mimeType,
      },
    });
  }

  const response = await ai.models.generateContent({
    model: "gemini-3-flash-preview",
    contents: [
      { role: "user", parts: userParts },
      ...history
    ],
    config: {
      systemInstruction,
    },
  });

  return response.text;
};

export const generateQuestionsFromNotes = async (notes: string) => {
  try {
    const response = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: `Extract term-definition pairs from the following notes. 
      Return them as a JSON array of objects with "term" and "definition" properties.
      If no clear terms are found, try to summarize key concepts as term-definition pairs.
      
      Example:
      "Photosynthesis is the process by which plants use sunlight to synthesize foods."
      -> [{"term": "Photosynthesis", "definition": "The process by which plants use sunlight to synthesize foods from carbon dioxide and water."}]
      
      Notes:
      ${notes}`,
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              term: { type: Type.STRING },
              definition: { type: Type.STRING },
            },
            required: ["term", "definition"],
          },
        },
      },
    });

    const text = response.text;
    if (!text) {
      console.warn("AI returned empty response for notes generation");
      return [];
    }
    return JSON.parse(text);
  } catch (e) {
    console.error("Failed to generate or parse AI questions", e);
    return [];
  }
};

export const generateTestQuestions = async (testName: string, count: number, difficulty: string, type: string, subtopic?: string) => {
  try {
    const response = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: `Generate ${count} ${difficulty} level ${type} questions for the ${testName} exam${subtopic && subtopic !== 'All' ? ` specifically focusing on ${subtopic}` : ''}. 
      Return them as a JSON array of objects.
      
      Each object must have:
      - "text": The question text.
      - "options": An array of 4 strings (for multiple choice) or an empty array (for short answer/FRQ).
      - "correctAnswer": The correct answer string.
      - "explanation": A detailed explanation of why the answer is correct.
      - "source": A string like "${testName} · Dynamic Practice".
      
      If the type is "Multiple Choice", provide 4 distinct options and ensure the correct answer is one of them.
      If the type is "Short Answer" or "FRQ", provide the ideal answer in "correctAnswer".`,
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              text: { type: Type.STRING },
              options: { 
                type: Type.ARRAY,
                items: { type: Type.STRING }
              },
              correctAnswer: { type: Type.STRING },
              explanation: { type: Type.STRING },
              source: { type: Type.STRING },
            },
            required: ["text", "options", "correctAnswer", "explanation", "source"],
          },
        },
      },
    });

    const text = response.text;
    if (!text) return [];
    return JSON.parse(text);
  } catch (e) {
    console.error("Failed to generate test questions", e);
    return [];
  }
};

export const generateQuizFromNotes = async (notes: string, count: number, difficulty: string, type: string) => {
  try {
    const response = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: `Based on the following notes, generate ${count} ${difficulty} level ${type} questions.
      Return them as a JSON array of objects.
      
      Each object must have:
      - "text": The question text.
      - "options": An array of 4 strings (for multiple choice) or an empty array (for short answer/FRQ).
      - "correctAnswer": The correct answer string.
      - "explanation": A detailed explanation based on the notes.
      
      Notes:
      ${notes}`,
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              text: { type: Type.STRING },
              options: { 
                type: Type.ARRAY,
                items: { type: Type.STRING }
              },
              correctAnswer: { type: Type.STRING },
              explanation: { type: Type.STRING },
            },
            required: ["text", "options", "correctAnswer", "explanation"],
          },
        },
      },
    });

    const text = response.text;
    if (!text) return [];
    return JSON.parse(text);
  } catch (e) {
    console.error("Failed to generate quiz from notes", e);
    return [];
  }
};

export const generateNotesFromAudio = async (audioData: string, mimeType: string) => {
  try {
    const response = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: [
        {
          parts: [
            { text: "Listen to this lecture recording and generate a set of study notes. First, provide a comprehensive summary of the lecture content. Second, extract at least 10 key term-definition pairs from the lecture. Return the result in JSON format." },
            { inlineData: { data: audioData, mimeType } }
          ]
        }
      ],
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            summary: { type: Type.STRING, description: "A detailed summary of the lecture." },
            questions: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  term: { type: Type.STRING },
                  definition: { type: Type.STRING }
                },
                required: ["term", "definition"]
              }
            }
          },
          required: ["summary", "questions"]
        }
      }
    });

    const text = response.text;
    if (!text) return null;
    return JSON.parse(text);
  } catch (e) {
    console.error("Failed to generate notes from audio", e);
    return null;
  }
};

export const generateNotesFromTopic = async (topic: string, explanation: string) => {
  try {
    const response = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: `Generate comprehensive study notes for the following topic: "${topic}". 
      Context provided by user: "${explanation}".
      
      First, provide a detailed explanation/summary of this topic.
      Second, extract at least 10 key term-definition pairs.
      
      Return the result in JSON format.`,
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            summary: { type: Type.STRING, description: "A detailed explanation of the topic." },
            questions: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  term: { type: Type.STRING },
                  definition: { type: Type.STRING }
                },
                required: ["term", "definition"]
              }
            }
          },
          required: ["summary", "questions"]
        }
      }
    });

    const text = response.text;
    if (!text) return null;
    return JSON.parse(text);
  } catch (e) {
    console.error("Failed to generate notes from topic", e);
    return null;
  }
};
