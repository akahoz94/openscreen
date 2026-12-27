//! Dev probe: run the export's own ducking over two real files and write the result, so the
//! dip can be measured instead of guessed.
//!
//! `cargo run -p openscreen-compositor --example duck_probe -- <voice> <bed> <out-prefix> <voice-gain-db> <seconds>`
//!
//! Writes `<out-prefix>-on.wav` (ducking on) and `<out-prefix>-off.wav` (ducking off). Both are
//! the same music bed under the same voice, so the difference between them is the dip and
//! nothing else — measure their per-block ratio to see the curve the mixer actually applied.

use std::env;
use std::fs::File;
use std::io::{BufWriter, Write};

use openscreen_compositor::audio::{decode_clip_audio, mix_external_tracks};
use openscreen_compositor::scene::{SceneAudioTrack, SceneAudioTrackKind};

const SR: usize = 48_000;

fn main() {
    let args: Vec<String> = env::args().collect();
    if args.len() < 6 {
        eprintln!("usage: duck_probe <voice> <bed> <out-prefix> <voice-gain-db> <seconds>");
        std::process::exit(2);
    }
    let voice_path = &args[1];
    let bed_path = &args[2];
    let prefix = &args[3];
    let voice_gain: f32 = args[4].parse().expect("voice gain in dB");
    let seconds: f64 = args[5].parse().expect("seconds");

    let bed = decode_clip_audio(bed_path, 0.0, seconds)
        .expect("decode the bed")
        .expect("the bed has audio");
    let frames = bed.first().map_or(0, Vec::len);

    let tracks = vec![
        SceneAudioTrack {
            path: voice_path.clone(),
            kind: SceneAudioTrackKind::Voiceover,
            start_sec: 0.0,
            gain_db: voice_gain,
            trim_start_sec: 0.0,
            trim_end_sec: Some(seconds),
            ..Default::default()
        },
        SceneAudioTrack {
            path: bed_path.clone(),
            kind: SceneAudioTrackKind::Music,
            start_sec: 0.0,
            gain_db: 0.0,
            trim_start_sec: 0.0,
            trim_end_sec: Some(seconds),
            ..Default::default()
        },
    ];

    // The programme is the picture's own audio. Silence here, like a take whose recording is
    // muted and whose voice comes from the microphone stem — the case that was reported.
    let silent: Vec<Vec<f32>> = bed.iter().map(|channel| vec![0.0f32; channel.len()]).collect();
    for (label, ducking) in [("on", true), ("off", false)] {
        let mixed = mix_external_tracks(silent.clone(), &tracks, ducking);
        let path = format!("{prefix}-{label}.wav");
        write_wav(&path, &mixed);
        println!("{path}: {} frames", frames);
    }
}

/// 16-bit stereo RIFF, so any analyser can open it without an extra dependency.
fn write_wav(path: &str, pcm: &[Vec<f32>]) {
    let channels = pcm.len().max(1);
    let frames = pcm.first().map_or(0, Vec::len);
    let data_len = frames * channels * 2;
    let mut out = BufWriter::new(File::create(path).expect("create the wav"));
    out.write_all(b"RIFF").unwrap();
    out.write_all(&(36 + data_len as u32).to_le_bytes()).unwrap();
    out.write_all(b"WAVEfmt ").unwrap();
    out.write_all(&16u32.to_le_bytes()).unwrap();
    out.write_all(&1u16.to_le_bytes()).unwrap();
    out.write_all(&(channels as u16).to_le_bytes()).unwrap();
    out.write_all(&(SR as u32).to_le_bytes()).unwrap();
    out.write_all(&((SR * channels * 2) as u32).to_le_bytes()).unwrap();
    out.write_all(&((channels * 2) as u16).to_le_bytes()).unwrap();
    out.write_all(&16u16.to_le_bytes()).unwrap();
    out.write_all(b"data").unwrap();
    out.write_all(&(data_len as u32).to_le_bytes()).unwrap();
    for frame in 0..frames {
        for channel in 0..channels {
            let sample = pcm[channel][frame].clamp(-1.0, 1.0);
            let value = (sample * 32_767.0).round() as i16;
            out.write_all(&value.to_le_bytes()).unwrap();
        }
    }
}
