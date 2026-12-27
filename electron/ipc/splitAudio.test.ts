import { describe, expect, it } from "vitest";
import { wantsSplitAudio } from "./splitAudio";

const both = { microphone: { enabled: true }, system: { enabled: true } };

describe("wantsSplitAudio", () => {
	it("writes both stems when the switch is on and both sources record", () => {
		expect(wantsSplitAudio(true, both)).toBe(true);
	});

	it("writes nothing when the user turned the switch off", () => {
		// The take's own track still carries the mix, so this costs the spare
		// tracks and nothing else.
		expect(wantsSplitAudio(false, both)).toBe(false);
	});

	it("writes nothing with only the microphone on", () => {
		// A microphone stem alone would be a second copy of what the mix already
		// holds; the pair is what makes the split worth its disk.
		expect(wantsSplitAudio(true, { microphone: { enabled: true }, system: { enabled: false } })).toBe(
			false,
		);
	});

	it("writes nothing with only the computer's sound on", () => {
		expect(wantsSplitAudio(true, { microphone: { enabled: false }, system: { enabled: true } })).toBe(
			false,
		);
	});
});
