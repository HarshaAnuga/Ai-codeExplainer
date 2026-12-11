"use server";

import { fetchGithubContextClient, parseGithubUrl } from "../utils/github";

function getApiBaseUrl() {
  return (import.meta.env.VITE_API_BASE_URL || "http://localhost:3002").replace(/\/+$/, "");
}

export async function explain( prevState,formData){
    const code=formData.get("code");
    const language=formData.get("language");
    console.log(`Generating explanation for ${language}`);
    try{
        const res= await fetch(`${import.meta.env.VITE_API_BASE_URL}/explain-code`,{
            method:"POST",
            headers:{"Content-Type": "application/json"},
                body:JSON.stringify({code,language}),

           });

        if(!res.ok){
            return{
                success:false,
                error:`Failed to fetch the results`,
            }
        }
         const data =await res.json();
            return{
                success:true,
                data,
            };
        }catch(err){
            return{
                sucess:false,
                error:`An Error Occurred:${err?.message}`,
            };

        }
    }

export async function explainGithub(_prevState, formData) {
  const url = String(formData.get("githubUrl") || "").trim();
  const focus = String(formData.get("focus") || "").trim();

  try {
    parseGithubUrl(url);
  } catch (err) {
    return {
      success: false,
      error: err?.message || "Invalid GitHub URL.",
    };
  }

  const baseUrl = getApiBaseUrl();

  try {
    const res = await fetch(`${baseUrl}/explain-github`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url, focus }),
    });

    if (res.status === 404) {
      // Fallback if backend only exposes /explain-code (e.g. older deployment)
      const { meta, promptContext, language } = await fetchGithubContextClient(url);
      const codePayload = focus
        ? `// Focus: ${focus}\n\n${promptContext}`.slice(0, 48_000)
        : promptContext;

      const fallbackRes = await fetch(`${baseUrl}/explain-code`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: codePayload,
          language: language || "code",
        }),
      });

      if (!fallbackRes.ok) {
        const errBody = await fallbackRes.json().catch(() => ({}));
        return {
          success: false,
          error: errBody?.error || "Failed to generate explanation for this GitHub link.",
        };
      }

      const fallbackData = await fallbackRes.json();
      return {
        success: true,
        data: {
          explanation: fallbackData.explanation,
          meta,
        },
      };
    }

    if (!res.ok) {
      const errBody = await res.json().catch(() => ({}));
      return {
        success: false,
        error: errBody?.error || "Failed to fetch the GitHub explanation.",
      };
    }

    const data = await res.json();
    return {
      success: true,
      data,
    };
  } catch (err) {
    return {
      success: false,
      error: err?.message || "An error occurred while explaining the GitHub link.",
    };
  }
}

