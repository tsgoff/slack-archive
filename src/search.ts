import fs from "fs-extra";
import ora, { Ora } from "ora";
import { getChannelName } from "./channels.js";

import {
  NO_SEARCH,
  SEARCH_DATA_PATH,
  SEARCH_PATH,
  SEARCH_TEMPLATE_PATH,
} from "./config.js";

import { SearchFile, SearchMessage, SearchPageIndex } from "./interfaces";
import {
  getChannels,
  getMessages,
  getSearchFile,
  getUsers,
} from "./data-load.js";

// Format:
// INDEX_OF_PAGES[channelId] = [ ts0, ts1, ts2 ... ]
const INDEX_OF_PAGES: SearchPageIndex = {};

export function recordPage(channelId?: string, timestamp?: string) {
  if (!channelId || !timestamp) {
    console.warn(
      `Search: Cannot record page: channelId: ${channelId} timestamp: ${timestamp}`
    );
    return;
  }

  if (!INDEX_OF_PAGES[channelId]) {
    INDEX_OF_PAGES[channelId] = [];
  }

  INDEX_OF_PAGES[channelId].push(timestamp);
}

export async function createSearch() {
  if (NO_SEARCH) return;

  const spinner = ora(`Creating search file...`).start();
  spinner.render();

  await createSearchFile(spinner);
  await createSearchHTML();

  spinner.succeed(`Search file created`);
}

/**
 * NEW IMPLEMENTATION:
 * Instead of creating one huge search.js with millions of messages,
 * we create MANY SMALL CHUNKS (search-0001.json, search-0002.json, ...)
 * plus a small metadata JS file.
 */
async function createSearchFile(spinner: Ora) {
  const existingData = await getSearchFile();
  const users = await getUsers();
  const channels = await getChannels();

  // Metadata object (small!)
  const result: any = {
    channels: {},
    users: {},
    pages: { ...existingData.pages, ...INDEX_OF_PAGES },
    chunks: [], // holds filenames of chunked search data
  };

  // Load users
  for (const user in users) {
    result.users[user] = users[user].name || users[user].real_name || "Unknown";
  }

  // Build chunk directory
  const chunkDir = SEARCH_DATA_PATH.replace(/search\.js$/, "search");
  await fs.ensureDir(chunkDir);

  // Chunking parameters
  const CHUNK_SIZE = 20000;
  let chunk: SearchMessage[] = [];
  let chunkIndex = 1;

  // Per-channel processing
  for (const channel of channels) {
    if (!channel.id) continue;

    const name = getChannelName(channel);

    spinner.text = `Creating search messages for channel ${name}`;
    spinner.render();

    const messages = (await getMessages(channel.id, true)).map((message) => {
      return {
        c: name,
        m: message.text,
        u: message.user,
        t: message.ts,
      };
    });

    // Add messages into chunks
    for (const msg of messages) {
      chunk.push(msg);

      if (chunk.length >= CHUNK_SIZE) {
        const filename = `search-${String(chunkIndex).padStart(4, "0")}.json`;
        const filePath = `${chunkDir}/${filename}`;

        await fs.writeJson(filePath, chunk);
        result.chunks.push(filename);

        chunk = [];
        chunkIndex++;
      }
    }

    result.channels[channel.id] = name;
  }

  // Write final chunk
  if (chunk.length > 0) {
    const filename = `search-${String(chunkIndex).padStart(4, "0")}.json`;
    const filePath = `${chunkDir}/${filename}`;
    await fs.writeJson(filePath, chunk);
    result.chunks.push(filename);
  }

  // Write metadata file (very small)
  const jsContent = `window.search_meta = ${JSON.stringify(result)};`;
  await fs.outputFile(SEARCH_DATA_PATH, jsContent);
}

/**
 * Search HTML generator (unchanged, fully compatible)
 */
async function createSearchHTML() {
  let template = fs.readFileSync(SEARCH_TEMPLATE_PATH, "utf8");

  template = template.replace(
    "<!-- react -->",
    getScript(`react@18.2.0/umd/react.production.min.js`)
  );
  template = template.replace(
    "<!-- react-dom -->",
    getScript(`react-dom@18.2.0/umd/react-dom.production.min.js`)
  );
  template = template.replace(
    `<!-- babel -->`,
    getScript(`babel-standalone@6.26.0/babel.min.js`)
  );
  template = template.replace(
    `<!-- minisearch -->`,
    getScript("minisearch@5.0.0/dist/umd/index.min.js")
  );

  template = template.replace(`<!-- Size -->`, getSize());

  fs.outputFileSync(SEARCH_PATH, template);
}

function getSize() {
  const mb = fs.statSync(SEARCH_DATA_PATH).size / 1048576; //MB
  return `Loading ${Math.round(mb)}MB of data`;
}

function getScript(script: string) {
  return `<script crossorigin src="https://cdn.jsdelivr.net/npm/${script}"></script>`;
}
