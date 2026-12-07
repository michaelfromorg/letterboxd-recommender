import { DiaryEntry, RecommendedFilm } from "./types.js";

export async function getChatGPTRecommendations(
  history: DiaryEntry[],
  alreadySeen: RecommendedFilm[],
  genre: string | undefined,
  retries: number = 3
): Promise<RecommendedFilm[]> {
  if (retries <= 0) {
    throw new Error("Failed to get ChatGPT recommendations after retries");
  }

  const apiKey = process.env.OpenApiKey as string;
  const historyText = formatHistory(history);

  // TODO(michaelfromyeg): add Gemini support
  const apiUrl = "https://api.openai.com/v1/chat/completions";

  const genrePrompt = genre
    ? `I'd like to watch a movie in the ${genre} genre. `
    : "";
  const alreadySeenPrompt =
    alreadySeen.length > 0
      ? `I've already seen ${alreadySeen
          .map((film) => film.name)
          .join(", ")} also. DO NOT recommend those.`
      : "";
  const prompt = `${genrePrompt}Based on my recent Letterboxd diary, recommend 4 movies I haven't seen before. 

${historyText}

Provide your recommendations in the following JSON format:
[
  {
    "name": "Movie Title 1",
    "year": "2001",
    "reason": "Brief reason for recommendation"
  },
  {
    "name": "Movie Title 2",
    "year": "2002",
    "reason": "Brief reason for recommendation"
  },
  {
    "name": "Movie Title 3",
    "year": "2003",
    "reason": "Brief reason for recommendation"
  },
  {
    "name": "Movie Title 4",
    "year": "2004",
    "reason": "Brief reason for recommendation"
  }
]
where name is the title of the movie, year is its release year, and the reason is a brief explanation for the recommendation. The reasoning should show a clear link to my Letterboxd diary.

The movie recommendations must be new movies, i.e., they should NOT be present within my diary.${alreadySeenPrompt} Your response must be valid JSON.`;

  if (!apiKey) {
    throw new Error("Missing OpenAI API key");
  }

  const response = await fetch(apiUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: "gpt-4o-mini", // gpt-3.5-turbo
      messages: [{ role: "user", content: prompt }],
      temperature: 0.7,
    }),
  });

  if (!response.ok) {
    throw new Error(`ChatGPT API request failed: ${response.statusText}`);
  }

  const data = await response.json();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let recommendationsJson = (data as any).choices[0].message.content;

  // check if the answer is wrapped by ```json ... ``` and strip that
  const jsonStart = recommendationsJson.indexOf("```json");
  if (jsonStart !== -1) {
    recommendationsJson = recommendationsJson.slice(jsonStart + 7);
    const jsonEnd = recommendationsJson.indexOf("```");
    if (jsonEnd !== -1) {
      recommendationsJson = recommendationsJson.slice(0, jsonEnd);
    }
  }

  try {
    const recommendedFilms = JSON.parse(
      recommendationsJson
    ) as RecommendedFilm[];

    if (recommendedFilms.length !== 4) {
      console.warn(
        "Received unexpected number of recommendations:",
        recommendedFilms
      );
      return await getChatGPTRecommendations(
        history,
        alreadySeen,
        genre,
        retries - 1
      );
    }

    const seenTitles = new Set(
      history.map((entry) => entry.title.toLowerCase())
    );
    const newAlreadySeen = recommendedFilms.filter((film) =>
      seenTitles.has(film.name.toLowerCase())
    );
    if (newAlreadySeen.length >= 2) {
      console.warn(
        "Received more than 50% duplicate recommendations:",
        recommendedFilms
      );
      return await getChatGPTRecommendations(
        history,
        [...alreadySeen, ...newAlreadySeen],
        genre,
        retries - 1
      );
    }

    return recommendedFilms;
  } catch (error) {
    console.error("Error parsing ChatGPT response:", error);
    throw new Error("Failed to parse ChatGPT recommendations");
  }
}

function formatHistory(history: DiaryEntry[]): string {
  return history
    .map((entry) => {
      const rating = entry.rating ? `${entry.rating}/5` : "unrated";
      const liked = entry.liked ? ", liked" : "";
      const review = entry.review ? `\n  Review: ${entry.review}` : "";
      return `- ${entry.title} (${entry.year}): ${rating}${liked}${review}`;
    })
    .join("\n");
}
