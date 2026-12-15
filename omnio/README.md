# Soniox Omnio examples

Starting points for building with [Soniox Omnio](https://docs.soniox.com/omnio). Each example comes in a Python and a Node.js version, and each has a step-by-step guide in the Soniox documentation.

| Example | What it does | Guide |
| --- | --- | --- |
| [**In-app assistant**](in-app-assistant/) | A web page where a user speaks or types to book a dental appointment. The backend creates the interaction and runs the booking tools as webhooks. The browser shows the free times and the user picks one. | [Build an in-app assistant](https://docs.soniox.com/guides/omnio/in-app-assistant) |
| [**Phone agent**](phone-agent/) | A bridge between a phone call and Omnio that books the same appointments by phone. Bring your own telephony provider. | [Build a phone agent](https://docs.soniox.com/guides/omnio/phone-agent) |

## 1. Get API key

Create a [Soniox account](https://console.soniox.com/signup) and log in to the [Soniox Console](https://console.soniox.com) to get an API key. Export it as an environment variable:

```sh
export SONIOX_API_KEY=<YOUR_API_KEY>
```

## 2. Get examples

```sh
git clone https://github.com/soniox/soniox_examples
cd soniox_examples/omnio
```

The Python versions need Python 3.10 or later. The Node.js versions need Node.js 22 or later.

## 3. Run the in-app assistant

Soniox calls the booking webhooks over the internet. Expose port 3000 at a public HTTPS URL, for example with `ngrok http 3000` in a second terminal. In the first terminal, set that URL as `PUBLIC_URL`:

```sh
export PUBLIC_URL=https://your-public-host.example.com
# A random secret. It protects the webhooks from other callers.
export WEBHOOK_SECRET=$(openssl rand -hex 32)
```

<details open>
<summary><b>Python</b></summary>

```sh
cd in-app-assistant/python
python3 -m venv venv
source venv/bin/activate
pip install -r requirements.txt
flask --app app run --port 3000
```

</details>

<details>
<summary><b>Node.js</b></summary>

```sh
cd in-app-assistant/nodejs
npm install
npm start
```

</details>

Open `http://localhost:3000`, select **Talk to the assistant**, and ask for an appointment next week.

## 4. Connect the phone agent

The phone agent does not run on its own. It needs a telephony provider that streams the audio of the call to the bridge in 8 kHz G.711 μ-law, plays the audio the bridge returns, and can clear queued audio.

<details open>
<summary><b>Python</b></summary>

```sh
cd phone-agent/python
python3 -m venv venv
source venv/bin/activate
pip install -r requirements.txt
```

Implement `PhoneCall` in `phone.py` on top of the provider's media stream, then call `handle_call` in `agent.py` for each call.

</details>

<details>
<summary><b>Node.js</b></summary>

```sh
cd phone-agent/nodejs
npm install
```

Implement `PhoneCall` in `phone.js` on top of the provider's media stream, then call `handleCall` in `agent.js` for each call.

</details>

See [Connect a telephony provider](https://docs.soniox.com/guides/omnio/phone-agent#connect-a-telephony-provider) for Twilio, Telnyx, Vonage, Plivo, Asterisk, and FreeSWITCH.
