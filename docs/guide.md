# Player guide

## First session

1. Start the local server described in the [README](../README.md). Lower the master level before enabling audio.
2. Click the program name and select **A001 · Sunrise Lead**. The arrows step through the 24 programs. **Demo** starts or stops a short melody on the selected part.
3. Play the keys with a pointer or touch. On a computer keyboard, `A W S E D F T G Y H U J K O L P ;` plays consecutive semitones starting at C4. The octave buttons move both keyboards from two octaves below to three above their initial range.
4. Drag a dial up or right to increase its value. Hold Shift while dragging for fine control. With a dial focused, use the arrows for single steps, Page Up or Page Down for larger steps and Home or End for the limits. The wheel steps a dial and double-click restores its default.
5. Use **Hold** to latch local notes. Turn it off to release latched notes. **All notes off** or Escape cancels the demo, clears held keys and effect tails across all parts, and resets performance controllers. Leaving the window also clears notes.
6. Click the top display trace to alternate between waveform and spectrum. Short displays prioritize the keys and editor. Scroll inside the parameter area and swipe the tab row to reveal additional pages.

The top **Master** changes the entire output. **Voice → Volume** belongs to a program. **Multi → Gain** trims that program within a performance. Settings live in memory until you save a file.

## Sound design

Each part has four primary oscillators. A dark oscillator lamp indicates a zero base level. Set a positive level or use a matrix route to bring it into the mix. Coarse pitch uses semitones and fine tuning uses cents. Detune sets the tuning range across a unison stack. Spread moves the outer voices towards the stereo edges.

| Engine | Operation | Starting point |
| --- | --- | --- |
| Virtual Analog | Choose sawtooth, square, triangle or sine. Square exposes pulse width. | A006 Silver Reed |
| Hypersaw | Stack 3–32 saws with nonlinear detune spacing and slow independent drift. Side Mix controls outer lanes relative to the center. | B001 Horizon Stack |
| Wavetable | Sweep Position from sine through triangle and odd harmonics to a brighter spectrum. | C004 Prism |
| FM | Set the modulator-to-carrier frequency ratio, then increase FM Index to introduce sidebands. | C001 Electric Tines |

The two sub-oscillators tune down independently by up to 36 semitones. **Ring Mod** crossfades the first two oscillators from their sum to their product when oscillator 2 is active. **Width** adjusts the side signal before effects. **Glide** slews from the most recently played note on the part.

### Filters and modulation

Filters run in order from 1 to 4. Choose a filter mode to enable a bypassed stage. Resonance emphasizes the cutoff region. Drive saturates the filter input. Tracking at 100% moves the cutoff by one octave per octave of keyboard pitch. Env 2 can sweep each filter up or down.

Envelope 1 controls amplitude. Its release determines the lifetime of a voice. Envelope 2 supplies the filter envelope. LFO 1 and the modulation wheel animate filter 1. Other envelopes and LFOs become audible through matrix assignments. Set an LFO depth above zero before using it. The **Filters** page repeats the Envelope 2 and LFO 1 controls for quick access.

To build a wavetable sweep from scratch, load **A005 · Init Patch**. Set oscillator 1 to **Wavetable** with Position at 50%. In **Modulation**, choose a triangle for LFO 2, set Rate to 0.3 Hz and Depth to 100%. In **Matrix**, set slot 1 to LFO 2, Wavetable and +50%. Hold a chord. To reverse the movement, change the amount to −50%.

Each of the eight matrix pages holds eight slots. Assign several sources to one destination to combine their contributions. Use the macros on **Arp** as manual sources for coordinated changes. A route with Off at either end or amount zero is inactive.

### Rhythm and effects

Select an arpeggiator pattern on **Arp**. Hold a chord and set tempo, division, octave range and gate length. Steps sets the pattern restart point. Up Down omits repeated endpoints. As Played follows key arrival order. Swing alternates longer and shorter steps. Each part runs from its own first note.

The effect chain runs from saturation and two shelving bands through chorus, stereo delay, reverb and a stereo-linked compressor. Delay Crossfeed at 100% routes each repeat to the opposite channel. Reverb Size sets decay, while Diffusion adjusts how the delay lines exchange energy. A zero time-effect mix clears its stored audio. For transparent dynamics, choose a compressor ratio of 1 and zero makeup gain.

## Parts and MIDI

**Part** selects what the editor, on-screen keyboard and demo control. In **Multi**, click a program name to edit that part. Every part has a channel, gain, pan, transpose and mute switch. New sessions map parts 1–16 to channels 1–16. Select the same MIDI channel on multiple parts to layer sounds. Changing a channel, muting a part or loading a patch clears the affected part's voices and tails.

Enable **MIDI** and grant browser permission to listen to connected inputs. Enable audio after returning from standby. Disconnecting an input stops sound to avoid stuck notes. A browser without Web MIDI can still play from local keys. Incoming program changes replace the matching parts' sound, so save edits first.

| Message | Result on matching parts |
| --- | --- |
| Note On, Note Off | MIDI keys 0–127 and velocity. Velocity zero releases the key. |
| Pitch bend | 14-bit bend over ±2 semitones, also a matrix source |
| Channel pressure | Pressure matrix source |
| CC 1 | Modulation wheel |
| CC 7, CC 10 | Performance volume and pan |
| CC 64 | Sustain at values 64–127 |
| CC 120, CC 123 | Immediately silence the part and clear tails |
| Program Change 0–23 | A001–A008, B001–B008 and C001–C008 in order |

## Saving and migration

**Save patch** stores the selected program. **Save all 16 parts** stores all sounds and mixer assignments. **Load** accepts either JSON file. A patch preserves the destination part's channel and mix. A performance replaces all 16 parts. Export a backup before replacing unsaved edits.

Enter **Bank**, **Category** and **Author** in the Save dialog to credit the selected sound. These fields are optional. The display shows the category and author above the patch name. Open Save to see or edit the complete credit on a small screen.

To build a bank, give several parts the same bank name and save the performance. When you load it, the preset menu groups those sounds by bank after the factory programs. The arrows step through both collections. Choosing a preset replaces the sound on the selected part, preserving its mixer settings. To play an existing part without replacing its sound, use the part selector. The menu keeps the original sounds until you load another performance or close the page. MIDI Program Change still addresses only the 24 factory programs.

The loader recognizes the original flat patch format and keeps compatible parameter IDs. Legacy documents contain dormant controls. Filters 2–4 default to bypass on migration. Unsupported modes fall back to Virtual Analog. Recheck levels, resonance, LFO movement and effects after migration because the new engine has different gain staging and algorithms. Use the archived instrument for the exact previous sound.
