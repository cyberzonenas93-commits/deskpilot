const args = process.argv.slice(2);

if (args.includes("--help") || args.includes("-h")) {
  printHelp();
  process.exit(0);
}

const options = parseArgs(args);
const report = renderBaselineReport(options);

if (options.output) {
  await import("node:fs/promises").then((fs) => fs.writeFile(options.output, report, "utf8"));
  console.log(`DeskPilot wrote the host baseline report to ${options.output}`);
  process.exit(0);
}

process.stdout.write(report);

function parseArgs(values) {
  const parsed = {
    platform: readFlag(values, "--platform", "mac"),
    network: readFlag(values, "--network", "unspecified"),
    transport: readFlag(values, "--transport", "webrtc"),
    quality: readFlag(values, "--quality", "balanced"),
    rtt: readFlag(values, "--rtt", "n/a"),
    frameDelay: readFlag(values, "--frame-delay", "n/a"),
    inputDelay: readFlag(values, "--input-delay", "n/a"),
    resize: readFlag(values, "--resize", "not_checked"),
    scroll: readFlag(values, "--scroll", "not_checked"),
    keyboard: readFlag(values, "--keyboard", "not_checked"),
    reconnect: readFlag(values, "--reconnect", "not_checked"),
    notes: readMultiFlag(values, "--note"),
    output: readFlag(values, "--output", "")
  };

  return parsed;
}

function renderBaselineReport(options) {
  const notes = options.notes.length
    ? options.notes.map((note) => `- ${note}`).join("\n")
    : "- Add short operator notes here.";

  return `# DeskPilot Host Validation Baseline

- Platform: ${options.platform}
- Network: ${options.network}
- Transport: ${options.transport}
- Quality: ${options.quality}
- RTT: ${options.rtt}
- Frame delay: ${options.frameDelay}
- Input delay: ${options.inputDelay}

## Manual Checks
- Resize behavior: ${options.resize}
- Scroll behavior: ${options.scroll}
- Keyboard mapping: ${options.keyboard}
- Reconnect behavior: ${options.reconnect}

## Notes
${notes}
`;
}

function readFlag(values, name, fallbackValue) {
  const index = values.indexOf(name);
  if (index < 0) {
    return fallbackValue;
  }

  const nextValue = values[index + 1];
  return typeof nextValue === "string" && nextValue.trim()
    ? nextValue.trim()
    : fallbackValue;
}

function readMultiFlag(values, name) {
  const results = [];

  for (let index = 0; index < values.length; index += 1) {
    if (values[index] === name) {
      const nextValue = values[index + 1];
      if (typeof nextValue === "string" && nextValue.trim()) {
        results.push(nextValue.trim());
      }
    }
  }

  return results;
}

function printHelp() {
  console.log(`Usage: node deskpilot/scripts/capture-host-baseline.mjs [options]

Options:
  --platform <mac|windows>     Host platform label
  --network <label>            Network label, for example office-wifi or hotspot
  --transport <label>          Transport label, for example webrtc or websocket-fallback
  --quality <label>            Active quality mode
  --rtt <ms>                   Round-trip time
  --frame-delay <ms>           Frame delay
  --input-delay <ms>           Input delay
  --resize <result>            Resize finding
  --scroll <result>            Scroll finding
  --keyboard <result>          Keyboard mapping finding
  --reconnect <result>         Reconnect finding
  --note <text>                Add one note line, repeat as needed
  --output <path>              Write the markdown report to a file
  --help                       Show this help
`);
}
