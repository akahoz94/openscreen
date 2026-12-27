// The keystroke overlay installs a low-level keyboard hook that observes every
// key typed during a take. It is off by default and opt-in per setting, and the
// helper must only install the hook when asked. The argv behaviour is pinned in
// windowsNativeRecordingSession.test.ts; this file covers the wiring that needs
// the whole Electron runtime and the native C++ branch.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");
const read = (...segs: string[]) => fs.readFileSync(path.join(root, ...segs), "utf8");

const handlers = read("electron/ipc/handlers.ts");
const cpp = read("electron/native/wgc-capture/src/cursor-sampler.cpp");
const defaults = read("electron/app-settings.ts");
const types = read("electron/ipc/handlers.ts");

function fnBody(source: string, name: string): string {
	const start = source.indexOf(`async function ${name}(`);
	expect(start, `no ${name}`).toBeGreaterThan(-1);
	const end = source.indexOf("\n}\n", start);
	return source.slice(start, end === -1 ? undefined : end);
}

describe("keystroke overlay is opt-in", () => {
	it("defaults off in both preference stores", () => {
		expect(defaults).toMatch(/keystrokeOverlayEnabled: false/);
		// handlers.ts carries the mirrored RecordingPrefs default.
		expect(types).toMatch(/keystrokeOverlayEnabled: false/);
		// Burned-in badges are the dangerous half: off, and only ever by request.
		expect(defaults).toMatch(/keystrokeOverlayInVideo: false/);
		expect(types).toMatch(/keystrokeOverlayInVideo: false/);
	});

	it("only starts the overlay and hook when the option is on", () => {
		const register = handlers.slice(handlers.indexOf("const setAppRecording"));
		const gate = register.slice(0, register.indexOf("const appSettings"));
		expect(gate).toContain("keystrokePrefs.keystrokeOverlayEnabled");
		// Protection must really apply, else badges (passwords included) land in the video.
		expect(gate).toContain("!keystrokeOverlayBlocker()");
		expect(gate).toContain("showKeystrokeOverlay");
		expect(gate).toContain("startKeystrokeKeyCapture");
		// Stop always tears down, even if the toggle was switched off mid-take.
		expect(gate).toContain("hideKeystrokeOverlay");
		expect(gate).toContain("stopKeystrokeKeyCapture");
	});

	it("hands the in-video answer to the overlay so it is built the right way", () => {
		const register = handlers.slice(handlers.indexOf("const setAppRecording"));
		const gate = register.slice(0, register.indexOf("const appSettings"));
		expect(gate).toContain("keystrokePrefs.keystrokeOverlayInVideo");
	});

	it("stops treating protection as a blocker once the badges belong in the video", () => {
		const blocker = handlers.slice(handlers.indexOf("export function keystrokeOverlayBlocker"));
		const body = blocker.slice(0, blocker.indexOf("\n}\n"));
		expect(body).toContain("if (keystrokeInVideoEnabled) return null;");
	});

	it("gates the cursor session's key callback on the option", () => {
		const body = fnBody(handlers, "startCursorRecording");
		expect(body).toContain("onKeyEvent: keystrokeKeysEnabled");
		expect(body).toContain("captureKeys: keystrokeKeysEnabled");
	});

	it("seeds and updates the module-level gate from the durable prefs and protection", () => {
		expect(handlers).toContain(
			"keystrokeKeysEnabled = recordingPrefs.get().keystrokeOverlayEnabled && !keystrokeOverlayBlocker()",
		);
		expect(handlers).toContain(
			"keystrokeKeysEnabled = next.keystrokeOverlayEnabled && !keystrokeOverlayBlocker()",
		);
	});

	// The --keys argv is pinned by behaviour in windowsNativeRecordingSession.test.ts,
	// not here: source-text assertions pass for wrong code and break on reformat.
	it("exposes the protection pre-flight check to the Record-mode row", () => {
		expect(handlers).toContain('ipcMain.handle("get-keystroke-overlay-availability"');
	});

	it("installs the native keyboard hook only with --keys", () => {
		expect(cpp).toContain('std::string(argv[3]) == "--keys"');
		// The hook call must be inside the opt-in branch, not unconditional.
		const optIn = cpp.indexOf("if (captureKeys)");
		const hook = cpp.indexOf("SetWindowsHookEx(WH_KEYBOARD_LL");
		expect(optIn, "no captureKeys branch").toBeGreaterThan(-1);
		expect(hook, "no keyboard hook").toBeGreaterThan(-1);
		expect(hook).toBeGreaterThan(optIn);
	});

	it("shows shortcuts, function keys and space, and drops plain typing", () => {
		// The IME owns the keystroke; the letter is on its way to a candidate window.
		expect(cpp).toContain("vk == VK_PROCESSKEY");
		// Keyviz's default policy: letters, digits and punctuation are text, not
		// shortcuts, and painting them is what smears typed text across a recording.
		expect(cpp).toContain("static bool isTextKey(");
		expect(cpp).toContain("return !isTextKey(vk);");
		// Ctrl/Alt/Win make any base key a shortcut; bare Shift does not (Shift+A is
		// a capital letter, which Keyviz suppresses by default too).
		expect(cpp).toContain("if (mods & (2 | 4 | 8)) return true;");
		// The space bar was asked for explicitly, so it must stay outside the text set.
		expect(cpp).toContain("vk == VK_SPACE");
		// A space that commits a pinyin candidate arrives right after the IME spoke.
		expect(cpp).toContain("g_lastImeMs");
	});
});
