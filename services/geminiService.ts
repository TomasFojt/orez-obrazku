
import { GoogleGenAI, Modality } from "@google/genai";
import type { GenerateContentResponse } from "@google/genai";

if (!process.env.API_KEY) {
    throw new Error("API_KEY environment variable is not set");
}

const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });

export const removeBackground = async (base64ImageData: string, mimeType: string): Promise<string> => {
  try {
    const response: GenerateContentResponse = await ai.models.generateContent({
      // FIX: Use the correct model for image editing.
      model: 'gemini-2.5-flash-image',
      contents: {
        parts: [
          {
            inlineData: {
              data: base64ImageData,
              mimeType: mimeType,
            },
          },
          {
            text: 'Remove the background from this product image, making the background fully transparent. Do not alter the product itself in any way. The main subject should be perfectly isolated.',
          },
        ],
      },
      config: {
        // FIX: responseModalities for image editing must be an array with a single Modality.IMAGE element.
        responseModalities: [Modality.IMAGE],
      },
    });

    for (const part of response.candidates?.[0]?.content?.parts || []) {
      if (part.inlineData) {
        return part.inlineData.data;
      }
    }
    
    throw new Error("AI did not return an image. It might have refused the request.");

  } catch (error) {
    console.error("Error calling Gemini API:", error);
    const errorMessage = error instanceof Error ? error.message : "An unknown error occurred with the AI service.";
    throw new Error(`AI processing failed: ${errorMessage}`);
  }
};
