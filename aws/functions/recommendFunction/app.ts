import { APIGatewayProxyEvent, APIGatewayProxyResult } from "aws-lambda";

import { getChatGPTRecommendations } from "./lib/ai.js";
import {
  fetchLetterboxdHistory,
  LetterboxdUserNotFoundError,
} from "./lib/letterboxd.js";
import { addTmdbDetails } from "./lib/tmdb.js";

export const lambdaHandler = async (
  event: APIGatewayProxyEvent
): Promise<APIGatewayProxyResult> => {
  const { username, genre } = event.queryStringParameters || {};
  console.log(`Received request for username: ${username}, genre: ${genre}`);

  if (!username) {
    return jsonResponse(400, { message: "Missing username parameter" });
  }

  try {
    const history = await fetchLetterboxdHistory(username);
    if (history.length === 0) {
      return jsonResponse(422, {
        message: `${username} has no recent diary entries to recommend from`,
      });
    }

    const recommendedFilms = await getChatGPTRecommendations(
      history,
      [],
      genre
    );
    await addTmdbDetails(recommendedFilms, process.env.TmdbApiKey as string);

    return jsonResponse(200, recommendedFilms);
  } catch (error) {
    if (error instanceof LetterboxdUserNotFoundError) {
      return jsonResponse(404, { message: error.message });
    }

    console.error("Error occurred while processing the request:", error);
    return jsonResponse(500, { message: "Internal Server Error" });
  }
};

function jsonResponse(statusCode: number, body: unknown): APIGatewayProxyResult {
  return {
    statusCode,
    headers: {
      "Access-Control-Allow-Headers": "Content-Type",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET",
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  };
}
