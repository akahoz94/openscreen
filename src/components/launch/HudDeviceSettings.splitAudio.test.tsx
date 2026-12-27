// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { TooltipProvider } from "../ui/tooltip";
import { HudDeviceSettings, type HudDeviceSettingsLabels } from "./HudDeviceSettings";

vi.mock("../../hooks/useAudioLevelMeter", () => ({
	useAudioLevelMeter: () => ({ level: 0 }),
}));
vi.mock("../../hooks/useCameraPreviewStream", () => ({
	useCameraPreviewStream: () => ({ stream: null, error: null }),
}));

const labels: HudDeviceSettingsLabels = {
	title: "Device settings",
	close: "Close",
	microphone: "Microphone",
	camera: "Camera",
	micLevel: "Input level",
	micHint: "Speak to check",
	micGain: "Microphone volume",
	systemAudio: "System audio",
	systemGain: "Computer volume",
	splitAudio: "Record sound on separate tracks",
	splitAudioHint: "Saves the microphone and the computer's sound as two extra files.",
	noMicrophones: "No microphone found",
	searching: "Searching...",
	noCameras: "No camera found",
	cameraUnavailable: "Camera unavailable",
	preview: "Preview",
	previewUnavailable: "Preview unavailable",
	about: "About",
	checkForUpdates: "Check for updates",
	checkingForUpdates: "Checking…",
	cameraQuality: "Camera quality",
	cameraQualityOptions: { "1080p": "1080p", "1440p": "1440p", "2160p": "4K" },
};

function renderPanel(
	overrides: Partial<Parameters<typeof HudDeviceSettings>[0]> = {},
): { onSplitAudioChange: ReturnType<typeof vi.fn> } {
	const onSplitAudioChange = vi.fn();
	render(
		<TooltipProvider>
			<HudDeviceSettings
				showMicrophone
				micDevices={[]}
				cameraDevices={[]}
				activeMicId={undefined}
				activeCameraId={undefined}
				cameraLoading={false}
				cameraError={null}
				labels={labels}
				versionLabel={null}
				canCheckForUpdates={false}
				checkingForUpdates={false}
				cameraQuality="1440p"
				onSelectCameraQuality={vi.fn()}
				micGainDb={0}
				systemGainDb={0}
				splitAudioEnabled
				onMicGainChange={vi.fn()}
				onSystemGainChange={vi.fn()}
				onSplitAudioChange={onSplitAudioChange}
				onSelectMic={vi.fn()}
				onSelectCamera={vi.fn()}
				onCheckForUpdates={vi.fn()}
				onClose={vi.fn()}
				panelRef={() => undefined}
				{...overrides}
			/>
		</TooltipProvider>,
	);
	return { onSplitAudioChange };
}

describe("HudDeviceSettings split-audio switch", () => {
	it("shows the stored choice, on by default", () => {
		renderPanel();

		expect((screen.getByTestId("split-audio-toggle") as HTMLInputElement).checked).toBe(true);
	});

	it("shows it off when the take is set to record the mix only", () => {
		renderPanel({ splitAudioEnabled: false });

		expect((screen.getByTestId("split-audio-toggle") as HTMLInputElement).checked).toBe(false);
	});

	it("reports the flip so the next take's request can honour it", () => {
		const { onSplitAudioChange } = renderPanel();

		fireEvent.click(screen.getByTestId("split-audio-toggle"));

		expect(onSplitAudioChange).toHaveBeenCalledWith(false);
	});

	it("is locked while the countdown or a take owns the controls", () => {
		renderPanel({ controlsLocked: true });

		expect((screen.getByTestId("split-audio-toggle") as HTMLInputElement).disabled).toBe(true);
	});
});
