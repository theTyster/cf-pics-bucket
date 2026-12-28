import type { Env } from "../_lib/env";
import { errorJson, json } from "../_lib/json";
import { routeParam } from "../_lib/media";
import { onRequestPost as postPhoto } from "../api/photos/index";
import { addComment, claimTicket, routeContext, sessionFor } from "../_lib/ai/additions";
import { MAX_PHOTOS_PER_DAY, aiAccess, aiOrigin } from "../_lib/ai/config";
import { activeConnection, addedToday, recordAddition } from "../_lib/ai/connections";

// One photo from an AI app, sent to the one-time address the add_photo tool
// gave it. From here on it is an ordinary upload by the person who connected
// the app. The address dies with the connection.
export const onRequestPost: PagesFunction<Env, "token"> = async ({ request, env, params }) => {
  if (!aiOrigin(request) || aiAccess(env) !== "add") return errorJson("Not found", 404);
  const ticket = await claimTicket(env, routeParam(params.token));
  if (!ticket) return errorJson("This address was already used or has expired. Ask for a new one.", 403);

  const connection = await activeConnection(env, ticket.connectionId);
  if (!connection?.canAdd) return errorJson("This connection can't add photos any more.", 403);
  if ((await addedToday(env, connection.personId, "photo")) >= MAX_PHOTOS_PER_DAY) {
    return errorJson("That's all the photos an AI app can add in a day.", 429);
  }

  const response = await postPhoto(
    routeContext({ env, request, params: {}, session: sessionFor(connection) }) as Parameters<typeof postPhoto>[0]
  );
  if (!response.ok) {
    await ticket.release();
    return response;
  }
  const { photo } = (await response.json()) as { photo: { id: string } };
  await recordAddition(env, connection, "photo", photo.id);
  const comment = ticket.caption ? await addComment(env, connection, photo.id, ticket.caption) : null;
  return json({ ok: true, id: photo.id, commentAdded: comment?.ok ?? false });
};
