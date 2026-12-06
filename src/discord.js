// Discord Activity hook. vendor/discord-sdk.js is the bundled @discord/embedded-app-sdk (served from our own origin,
// Discord's proxy blocks outside CDNs). CONFIG.DISCORD_CLIENT_ID = the application id. Outside Discord: null, web page.
// Sign-in: authorize → the worker's /token swaps the code for an access token (client secret lives on the worker)
// → authenticate gives the verified Discord user, used as the angler's id and name.
import { CONFIG, IN_DISCORD } from './config.js';

export async function discordIdentity() {
  const CLIENT_ID = CONFIG.DISCORD_CLIENT_ID;
  if (!IN_DISCORD || !CLIENT_ID) return null;
  try {
    const { DiscordSDK } = await import('../vendor/discord-sdk.js');
    const sdk = new DiscordSDK(CLIENT_ID);
    await sdk.ready();
    const { code } = await sdk.commands.authorize({ client_id: CLIENT_ID, response_type: 'code', state: '', prompt: 'none', scope: ['identify'] });
    const r = await fetch(CONFIG.WORKER_URL + '/token', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code, client_id: CLIENT_ID }) });
    const { access_token } = await r.json();
    const auth = await sdk.commands.authenticate({ access_token });
    return { id: 'd' + auth.user.id, name: auth.user.global_name || auth.user.username };
  } catch (e) {
    console.warn('discord sdk', e);
    return null;
  }
}
