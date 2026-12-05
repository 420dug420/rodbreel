// Discord Activity hook. Inside Discord, vendor/discord-sdk.js (the bundled @discord/embedded-app-sdk ESM build)
// must be served from your own origin — Discord's proxy blocks outside CDNs unless you add URL mappings.
// Set CLIENT_ID to your Discord application id. Outside Discord this returns null and the game runs as a web page.
const CLIENT_ID = '';

export async function discordIdentity() {
  const inDiscord = new URLSearchParams(location.search).has('frame_id');
  if (!inDiscord || !CLIENT_ID) return null;
  try {
    const { DiscordSDK } = await import('../vendor/discord-sdk.js');
    const sdk = new DiscordSDK(CLIENT_ID);
    await sdk.ready();
    // Full auth (authorize → token exchange on the worker → authenticate) gives a verified user id.
    // Until the worker's /token route is set up, use the instance participant info Discord passes in.
    const { code } = await sdk.commands.authorize({ client_id: CLIENT_ID, response_type: 'code', state: '', prompt: 'none', scope: ['identify'] });
    const r = await fetch('/.proxy/api/token', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code }) });
    const { access_token } = await r.json();
    const auth = await sdk.commands.authenticate({ access_token });
    return { id: 'd' + auth.user.id, name: auth.user.global_name || auth.user.username };
  } catch (e) {
    console.warn('discord sdk', e);
    return null;
  }
}
