// @vitest-environment jsdom
import { act, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { KeystrokeOverlay } from "./KeystrokeOverlay";

type KeyListener = (vk: number, modifiers?: number) => void;

describe("KeystrokeOverlay", () => {
	let pushKey: KeyListener = () => undefined;

	beforeEach(() => {
		window.electronAPI = {
			...window.electronAPI,
			onKeystrokeKey: (listener: KeyListener) => {
				pushKey = listener;
				return () => undefined;
			},
		} as typeof window.electronAPI;
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	it("shows a modifier followed by a regular key as one combined badge", () => {
		const { container } = render(<KeystrokeOverlay />);

		// The sampler sends the modifier press, then the letter with the modifier
		// bit held at event time. The overlay must compose "Ctrl+C", not two badges.
		act(() => pushKey(0x11, 2)); // Ctrl down (modifier bit for itself)
		act(() => pushKey(0x43, 2)); // C down while Ctrl held

		expect(container.textContent).toContain("Ctrl+C");
	});

	it("composes from the event-time modifier mask alone", () => {
		const { container } = render(<KeystrokeOverlay />);

		// No modifier keydown was ever delivered, but C arrives with Ctrl in its
		// mask (e.g. the first key seen mid-take). The mask alone must still yield
		// a combo rather than a bare "C".
		act(() => pushKey(0x43, 2));
		expect(container.textContent).toContain("Ctrl+C");
	});

	it("leaves an unmodified key as a bare badge", () => {
		const { container } = render(<KeystrokeOverlay />);
		act(() => pushKey(0x43, 0));
		expect(container.textContent).toBe("C");
	});

	it("an explicit zero mask overrides a locally accumulated modifier", () => {
		const { container } = render(<KeystrokeOverlay />);

		// A stream that omits the mask (older helper) still composes via local
		// accumulation. But once an explicit mask arrives it is authoritative:
		// Ctrl down with no mask, then C with mask 0 must read as a bare "C".
		act(() => pushKey(0x11)); // Ctrl down, mask omitted
		act(() => pushKey(0x43, 0)); // C down, explicit no-modifier mask

		expect(container.textContent).toContain("C");
		expect(container.textContent).not.toContain("Ctrl+C");
	});

	it("an omitted mask falls back to locally accumulated modifiers", () => {
		const { container } = render(<KeystrokeOverlay />);
		act(() => pushKey(0x11)); // Ctrl down, mask omitted
		act(() => pushKey(0x43)); // C down, mask omitted
		expect(container.textContent).toContain("Ctrl+C");
	});

	it("keeps a standalone modifier visible and clears the combo after the next key", () => {
		const { container } = render(<KeystrokeOverlay />);
		act(() => pushKey(0x11, 2)); // Ctrl alone
		expect(container.textContent).toContain("Ctrl");

		act(() => pushKey(0x43, 2)); // Ctrl+C
		expect(container.textContent).toContain("Ctrl+C");

		// A later key with no modifier must not inherit the released Ctrl.
		act(() => pushKey(0x44, 0)); // D, no modifiers
		expect(container.textContent).toContain("D");
		expect(container.textContent).not.toContain("Ctrl+D");
	});

	// The corner is a preference read on mount, so a corner that is not the default has to
	// actually move the strip — the top corners are new, and they change both axes.
	it("anchors the strip to the corner the preferences name", async () => {
		window.electronAPI = {
			...window.electronAPI,
			getRecordingPrefs: async () => ({ keystrokeBadgePlacement: "top-right" }),
		} as typeof window.electronAPI;
		const { container } = render(<KeystrokeOverlay />);
		act(() => pushKey(0x11, 2));

		const root = container.firstElementChild as HTMLElement;
		await vi.waitFor(() => expect(root.className).toContain("items-start"));
		expect(root.className).toContain("justify-end");
	});

	// Double-tapping a modifier is a real thing to demonstrate (sublime's "goto anything",
	// JetBrains' Search Everywhere), and it used to come out as two identical badges side
	// by side, which read as a single tap. The repeat now counts instead.
	it("counts a second tap of the same modifier instead of stacking a twin badge", () => {
		const { container } = render(<KeystrokeOverlay />);
		act(() => pushKey(0x11, 2)); // Ctrl alone
		expect(container.textContent).toBe("Ctrl");

		act(() => pushKey(0x11, 0)); // Ctrl again, before the first badge faded
		expect(container.textContent).toBe("Ctrl ×2");

		act(() => pushKey(0x11, 0)); // and a third
		expect(container.textContent).toBe("Ctrl ×3");
	});

	it("counts a repeated combo as well, and starts over after a different key", () => {
		const { container } = render(<KeystrokeOverlay />);
		act(() => pushKey(0x43, 2)); // Ctrl+C
		act(() => pushKey(0x43, 2)); // Ctrl+C again
		expect(container.textContent).toContain("Ctrl+C ×2");

		act(() => pushKey(0x56, 2)); // Ctrl+V: a different badge, no counter on it
		expect(container.textContent).toContain("Ctrl+V");
		expect(container.textContent).not.toContain("Ctrl+V ×");
	});
});
