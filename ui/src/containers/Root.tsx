import Box from "@mui/material/Box";
import CircularProgress from "@mui/material/CircularProgress";
import Typography from "@mui/material/Typography";
import { styled } from "@mui/material/styles";
import { useCallback, useEffect, useRef, useState } from "react";
import { shallowEqual, useSelector } from "react-redux";
import { Navigate, Route, Routes, useLocation, useNavigate, useParams } from "react-router-dom";
import { protoToGraph } from "../components/graph/types";
import MidiPanel from "../components/MidiPanel";
import OnboardingWizard from "../components/OnboardingWizard";
import SideBar from "../components/SideBar";
import TopBar from "../components/TopBar";
import TrayPopover from "../components/TrayPopover";
import UpdateDialog from "../components/UpdateDialog";
import UpdateSplash from "../components/UpdateSplash";
import {
  generateSoundKey,
  matchesKeyBinding,
  SOUND_STOP_ALL,
} from "../components/soundboard/utils";
import { isCloudAccountsEnabled } from "../config/features";
import { isFirebaseAuthEnabled } from "../config/firebase";
import {
  isControlLearnListening,
  MidiProvider,
} from "../contexts/MidiContext";
import { isBuiltinDucksPlugin } from "../data/builtinPlugins";
import { getUserInitials } from "../data/avatarPresets";
import { STARTER_PRESETS } from "../data/starterPresets";
import {
  continueOffline,
  logoutUser,
  setAuthUserToken,
  setEmailVerified,
  syncAuthUserProfile,
} from "../reducers/auth";
import FirebaseAuthService from "../services/FirebaseAuthService";
import {
  createAndEnable,
  fetchGraphs,
  setCurrentlyRunningGraph,
  syncCloudChains,
  updateSavedGraphNodeParameter,
  upsertSavedGraph,
} from "../reducers/dashboard";
import {
  setAudioDevice,
  toggleDucksIsRunning,
  toggleDucksIsStarted,
} from "../reducers/ducks";
import {
  addGraphMessage,
  setEditGraph,
  setOwnedGraph,
  updateNodeParameter,
} from "../reducers/graph";
import {
  migrateLegacyMidiBindings,
  migrateLegacyVoiceHotkeys,
} from "../reducers/midi";
import { listPlugins } from "../reducers/plugins";
import {
  clearAllMidiBindings,
  toggleStripRoute,
  updateMixerBus,
  updateMixerStrip,
} from "../reducers/mixer";
import {
  addDucksLog,
  clearGlobalHotkey,
  setConfigPath,
  setExePath,
  setOnboardingCompleted,
} from "../reducers/settings";
import {
  doesEventMatchMapping,
  midiService,
  midiValueToRange,
} from "../services/MidiService";
import { soundboardEngine } from "../services/SoundboardEngine";
import { services } from "../store";
import {
  selectAuth,
  selectDashboard,
  selectDucks,
  selectGraph,
  selectMidi,
  selectMixer,
  selectSettings,
  selectSoundboard,
  useAppDispatch,
} from "../store/hooks";
import { DECK_COLORS } from "../theme";
import type { UpdateStatus } from "../types/ducksApi";
import type { MidiTarget, MidiTriggerMode, SoundItem } from "../types/models";
import { isValidChainId, parseDucksDeepLink } from "../utils/deepLinks";
import Account from "./Account";
import AuthRoute from "./AuthRoute";
import Dashboard from "./Dashboard";
import GraphEditor from "./GraphEditor";
import LoginRegister from "./LoginRegister";
import Mixer from "./Mixer";
import PluginStore from "./PluginStore";
import Search from "./Search";
import Settings from "./Settings";
import Soundboard from "./Soundboard";

const StyledRoot = styled(Box)({
  height: "100%",
  display: "flex",
  flexDirection: "column",
  backgroundColor: DECK_COLORS.shell,
  overflow: "hidden",
});

const INITIAL_UPDATE_STATUS: UpdateStatus = {
  phase: "idle",
  currentVersion: "0.1.0",
  message: "Ready",
};

const ChainDeepLinkRoute = ({
  onOpenChain,
}: {
  onOpenChain: (uuid: string) => Promise<void>;
}) => {
  const { uuid } = useParams<{ uuid: string }>();
  const handledRef = useRef<string>("");

  useEffect(() => {
    const trimmed = (uuid ?? "").trim();
    if (!trimmed || handledRef.current === trimmed) {
      return;
    }
    handledRef.current = trimmed;
    void onOpenChain(trimmed);
  }, [onOpenChain, uuid]);

  return (
    <Box
      sx={{
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        gap: 2,
        py: 8,
      }}
    >
      <CircularProgress size={24} />
      <Typography color="text.secondary">Opening shared chain...</Typography>
    </Box>
  );
};

const Root = () => {
  const auth = useSelector(selectAuth, shallowEqual);
  const ducks = useSelector(selectDucks, shallowEqual);
  const dashboard = useSelector(selectDashboard, shallowEqual);
  const graph = useSelector(selectGraph, shallowEqual);
  const midi = useSelector(selectMidi, shallowEqual);
  const mixer = useSelector(selectMixer, shallowEqual);
  const settings = useSelector(selectSettings, shallowEqual);
  const soundboard = useSelector(selectSoundboard, shallowEqual);
  const dispatch = useAppDispatch();
  const location = useLocation();
  const navigate = useNavigate();
  const [updateStatus, setUpdateStatus] = useState<UpdateStatus>(INITIAL_UPDATE_STATUS);
  const [updateDialogOpen, setUpdateDialogOpen] = useState(false);
  const [onboardingOpen, setOnboardingOpen] = useState(false);
  const [audioClientReady, setAudioClientReady] = useState(false);
  const hasCheckedOnboardingRef = useRef(false);
  const syncedCloudSessionRef = useRef<string>("");

  const isSplashRoute = location.pathname === "/splash";
  const isTrayRoute = location.pathname === "/tray";
  const isAuxiliaryWindow = isSplashRoute || isTrayRoute;
  const cloudAccountsEnabled = isCloudAccountsEnabled();
  const showShell = !cloudAccountsEnabled || auth.isLoggedIn;

  // Hold latest state in refs so processRunner, tray IPC, and MIDI listeners register once on mount.
  const authRef = useRef(auth);
  const settingsRef = useRef(settings);
  const ducksRef = useRef(ducks);
  const dashboardRef = useRef(dashboard);
  const graphRef = useRef(graph);
  const midiRef = useRef(midi);
  const mixerRef = useRef(mixer);
  const soundboardRef = useRef(soundboard);
  const soundboardHotkeyLastFiredRef = useRef<Map<string, number>>(new Map());
  const voiceHandlersRef = useRef<{
    mute: () => void;
    bypass: () => void;
    cyclePreset: () => void;
  }>({
    mute: () => {},
    bypass: () => {},
    cyclePreset: () => {},
  });
  const pushMixerStateImmediateRef = useRef<
    (
      strips: typeof mixerRef.current.strips,
      buses: typeof mixerRef.current.buses
    ) => void
  >(() => {});
  const pushParamRef = useRef<
    (nodePath: string, paramName: string, value: number) => void
  >(() => {});

  useEffect(() => {
    authRef.current = auth;
    settingsRef.current = settings;
    ducksRef.current = ducks;
    dashboardRef.current = dashboard;
    graphRef.current = graph;
    midiRef.current = midi;
    mixerRef.current = mixer;
    soundboardRef.current = soundboard;
  }, [auth, settings, ducks, dashboard, graph, midi, mixer, soundboard]);

  // Own audio engine lifecycle listeners globally so tray toggling works regardless of active route.
  useEffect(() => {
    if (isAuxiliaryWindow) {
      return;
    }
    services.processRunner.onLogs((line) => {
      dispatch(addDucksLog(line));
    });
    services.processRunner.onStart(() => {
      dispatch(toggleDucksIsStarted(true));
    });
    services.processRunner.onStop(() => {
      setAudioClientReady(false);
      dispatch(toggleDucksIsRunning(false));
      dispatch(toggleDucksIsStarted(false));
    });
    services.processRunner.onRunning(() => {
      dispatch(toggleDucksIsRunning(true));
      void (async () => {
        try {
          const latestSettings = settingsRef.current;
          const latestDucks = ducksRef.current;
          const latestDashboard = dashboardRef.current;

          await services.audio.initialize(latestSettings.ducks.endpoints.audio);
          setAudioClientReady(true);
          void dispatch(listPlugins());
          const current = latestDucks.currentAudioDevice;
          if (
            (current.inputDeviceName || current.outputDeviceName || current.name) &&
            current.type
          ) {
            const inputName = current.inputDeviceName || current.name;
            const outputName = current.outputDeviceName || current.name;
            await services.audio.SetAudioDevice({
              input: { type: current.type, name: inputName },
              output: { type: current.type, name: outputName },
            });
            const res = await services.audio.CurrentAudioDevice();
            if (res.device) {
              dispatch(setAudioDevice(res.device));
            }
          } else {
            try {
              const res = await services.audio.CurrentAudioDevice();
              if (res?.device) {
                dispatch(setAudioDevice(res.device));
              }
            } catch {
              // Ignore when no audio device is selected yet.
            }
          }
          if (mixerRef.current.enabled) {
            const latestMixer = mixerRef.current;
            const neededIds = new Set(
              latestMixer.strips
                .map((s) => s.graphId)
                .filter((id) => Boolean(id))
            );
            for (const id of neededIds) {
              const g = latestDashboard.graphs.find((item) => item.id === id);
              if (g) {
                await services.audio.CreateGraph({ graph: g });
              }
            }
            await services.audio.SetMixerState({
              state: {
                enabled: true,
                strips: latestMixer.strips,
                buses: latestMixer.buses,
              },
            });
          } else if (latestDashboard.currentlyRunning) {
            const active = latestDashboard.graphs.find(
              (g) => g.id === latestDashboard.currentlyRunning
            );
            if (active) {
              await services.audio.CreateGraph({ graph: active });
              await services.audio.EnableGraph({ graph: { id: active.id } });
            }
          }
        } catch (err) {
          dispatch(addDucksLog(`Audio engine initialization error: ${String(err)}`));
        }
      })();
    });
  }, [dispatch, isAuxiliaryWindow]);

  // Keep the system tray popover and tooltip synced with live engine state.
  useEffect(() => {
    if (isAuxiliaryWindow) {
      return;
    }
    const activeGraph = dashboard.graphs.find(
      (g) => g.id === dashboard.currentlyRunning
    );
    const activeBuiltins = (activeGraph?.nodes ?? []).filter((n) =>
      isBuiltinDucksPlugin(n.instance)
    );
    const isFxBypassed =
      activeBuiltins.length > 0 &&
      activeBuiltins.every((n) => {
        const bp = n.instance?.parameters?.find((p) => p.name === "Bypass");
        return (bp?.value ?? 0) >= 0.5;
      });
    const micStrip = mixer.strips[0];

    window.ducksApi?.tray?.syncState({
      isStarted: ducks.isStarted,
      isRunning: ducks.isRunning,
      deviceName:
        ducks.currentAudioDevice.inputDeviceName ||
        ducks.currentAudioDevice.name ||
        "",
      sampleRate: ducks.currentAudioDevice.sampleRate || 0,
      activeGraphId: dashboard.currentlyRunning || "",
      isMuted: Boolean(mixer.enabled && micStrip?.muted),
      isFxBypassed,
      mixerEnabled: mixer.enabled,
      peakDb: -100,
      presets: STARTER_PRESETS.slice(0, 4).map((p) => ({
        id: p.graph.id,
        name: p.name,
      })),
    });
  }, [
    isAuxiliaryWindow,
    ducks.isStarted,
    ducks.isRunning,
    ducks.currentAudioDevice.inputDeviceName,
    ducks.currentAudioDevice.name,
    ducks.currentAudioDevice.sampleRate,
    dashboard.currentlyRunning,
    dashboard.graphs,
    mixer.enabled,
    mixer.strips,
  ]);

  // Migrate any legacy mixer.midiBindings once into the unified midi slice.
  useEffect(() => {
    if (isAuxiliaryWindow) {
      return;
    }
    const legacy = mixer.midiBindings;
    if (legacy && Object.keys(legacy).length > 0) {
      dispatch(
        migrateLegacyMidiBindings({
          bindings: legacy,
          enabled: mixer.midiEnabled,
        })
      );
      dispatch(clearAllMidiBindings());
    }
  }, [dispatch, isAuxiliaryWindow, mixer.midiBindings, mixer.midiEnabled]);

  // Migrate any legacy settings.ducks.globalHotkeys once into unified midi.hotkeys.
  useEffect(() => {
    if (isAuxiliaryWindow) {
      return;
    }
    const legacy = settings.ducks.globalHotkeys;
    if (!legacy) {
      return;
    }
    const hasMute = Boolean(
      legacy.muteMic && (legacy.muteMic.sequence || legacy.muteMic.events?.length)
    );
    const hasBypass = Boolean(
      legacy.toggleBypass &&
        (legacy.toggleBypass.sequence || legacy.toggleBypass.events?.length)
    );
    const hasCycle = Boolean(
      legacy.cyclePreset &&
        (legacy.cyclePreset.sequence || legacy.cyclePreset.events?.length)
    );
    if (hasMute || hasBypass || hasCycle) {
      dispatch(migrateLegacyVoiceHotkeys(legacy));
      if (hasMute) dispatch(clearGlobalHotkey("muteMic"));
      if (hasBypass) dispatch(clearGlobalHotkey("toggleBypass"));
      if (hasCycle) dispatch(clearGlobalHotkey("cyclePreset"));
    }
  }, [dispatch, isAuxiliaryWindow, settings.ducks.globalHotkeys]);

  const shouldUseNativeSoundboard = useCallback((): boolean => {
    const latestMixer = mixerRef.current;
    return (
      latestMixer.enabled &&
      ducksRef.current.isRunning &&
      latestMixer.strips.some(
        (s) => s.sourceKind === "MIXER_SOURCE_SOUNDBOARD"
      )
    );
  }, []);

  const shouldFireSoundboardHotkey = useCallback((actionKey: string): boolean => {
    const now = Date.now();
    const prev = soundboardHotkeyLastFiredRef.current.get(actionKey) ?? 0;
    if (now - prev < 80) {
      return false;
    }
    soundboardHotkeyLastFiredRef.current.set(actionKey, now);
    return true;
  }, []);

  const playSoundboardItem = useCallback(
    (sound: SoundItem) => {
      if (shouldUseNativeSoundboard()) {
        soundboardEngine.markNativePlaying(sound.uuid);
        void services.audio
          .PlaySoundboardClip({
            clipId: sound.uuid,
            filePath: sound.path,
            volume: sound.volume,
          })
          .then((res) => {
            if (res?.error?.reason) {
              soundboardEngine.clearNativePlaying(sound.uuid);
              dispatch(
                addDucksLog(`Soundboard playback error: ${res.error.reason}`)
              );
            }
          })
          .catch((err) => {
            soundboardEngine.clearNativePlaying(sound.uuid);
            dispatch(
              addDucksLog(`Soundboard playback error: ${String(err)}`)
            );
          });
      } else {
        soundboardEngine.play(sound);
      }
    },
    [dispatch, shouldUseNativeSoundboard]
  );

  const stopSoundboardItem = useCallback(
    (uuid: string) => {
      if (shouldUseNativeSoundboard()) {
        soundboardEngine.clearNativePlaying(uuid);
        void services.audio.StopSoundboardClips({ clipId: uuid });
      } else {
        soundboardEngine.stop(uuid);
      }
    },
    [shouldUseNativeSoundboard]
  );

  const stopAllSoundboardItems = useCallback(() => {
    if (shouldUseNativeSoundboard()) {
      soundboardEngine.clearNativePlaying();
      void services.audio.StopSoundboardClips({ clipId: "" });
    } else {
      soundboardEngine.stopAll();
    }
  }, [shouldUseNativeSoundboard]);

  // Keep Soundboard audio elements & output sink synced globally so hotkeys/MIDI work before visiting /soundboard.
  useEffect(() => {
    if (isAuxiliaryWindow) {
      return;
    }
    soundboardEngine.syncSounds(soundboard.sounds);
  }, [isAuxiliaryWindow, soundboard.sounds]);

  useEffect(() => {
    if (isAuxiliaryWindow) {
      return;
    }
    soundboardEngine.setOutputDevice(soundboard.playbackDevice);
  }, [isAuxiliaryWindow, soundboard.playbackDevice]);

  // Global in-window Soundboard keyboard hotkeys across every screen (Mixer, Home, Patchbay, Settings, Soundboard).
  useEffect(() => {
    if (isAuxiliaryWindow) {
      return;
    }
    return soundboardEngine.attachKeyListener(
      () => soundboardRef.current.keyMap,
      () => soundboardRef.current.sounds,
      {
        shouldIgnore: () => isControlLearnListening(),
        onPlay: (sound) => {
          if (shouldFireSoundboardHotkey(generateSoundKey(sound.uuid))) {
            playSoundboardItem(sound);
          }
        },
        onStopAll: () => {
          if (shouldFireSoundboardHotkey(SOUND_STOP_ALL)) {
            stopAllSoundboardItems();
          }
        },
      }
    );
  }, [
    isAuxiliaryWindow,
    playSoundboardItem,
    stopAllSoundboardItems,
    shouldFireSoundboardHotkey,
  ]);

  // Ensure persisted Soundboard hotkeys are registered with the native Win32 global keybinding hook.
  useEffect(() => {
    if (isAuxiliaryWindow) {
      return;
    }
    const kb = window.ducksApi?.keybinding;
    if (!kb) {
      return;
    }
    for (const binding of Object.values(soundboard.keyMap)) {
      if (!binding?.events?.length) continue;
      const codes = binding.events
        .map((e) => services.keybinding.convertEventToNative(e))
        .filter((c) => c > 0);
      if (codes.length > 0) {
        kb.register(codes, binding.events);
      }
    }
  }, [isAuxiliaryWindow, soundboard.keyMap]);

  const executeTriggerTarget = useCallback(
    (
      target: MidiTarget,
      triggerMode: MidiTriggerMode,
      edge: "press" | "release" | "none",
      invert: boolean
    ) => {
      if (edge === "none") {
        return;
      }
      const resolveBoolTrigger = (current: boolean): boolean | null => {
        if (triggerMode === "hold") {
          return edge === "press" ? !invert : invert;
        }
        return edge === "press" ? !current : null;
      };

      if (target.kind === "voice.mute") {
        if (edge === "press") {
          voiceHandlersRef.current.mute();
        }
        return;
      }
      if (target.kind === "voice.bypass") {
        if (edge === "press") {
          voiceHandlersRef.current.bypass();
        }
        return;
      }
      if (target.kind === "voice.cyclePreset") {
        if (edge === "press") {
          voiceHandlersRef.current.cyclePreset();
        }
        return;
      }

      const latestMixer = mixerRef.current;
      if (
        (target.kind === "mixer.strip.mute" ||
          target.kind === "mixer.strip.solo" ||
          target.kind === "mixer.strip.mono" ||
          target.kind === "mixer.strip.fxBypass") &&
        target.stripId
      ) {
        const strip = latestMixer.strips.find((s) => s.id === target.stripId);
        if (!strip) return;
        const field =
          target.kind === "mixer.strip.mute"
            ? "muted"
            : target.kind === "mixer.strip.solo"
            ? "solo"
            : target.kind === "mixer.strip.mono"
            ? "mono"
            : "fxBypass";
        const nextVal = resolveBoolTrigger(strip[field]);
        if (nextVal !== null && nextVal !== strip[field]) {
          dispatch(
            updateMixerStrip({ id: target.stripId, patch: { [field]: nextVal } })
          );
          const nextStrips = latestMixer.strips.map((s) =>
            s.id === target.stripId ? { ...s, [field]: nextVal } : s
          );
          mixerRef.current = { ...latestMixer, strips: nextStrips };
          pushMixerStateImmediateRef.current(nextStrips, latestMixer.buses);
        }
        return;
      }

      if (
        target.kind === "mixer.strip.route" &&
        target.stripId &&
        target.busId
      ) {
        const strip = latestMixer.strips.find((s) => s.id === target.stripId);
        if (!strip) return;
        const has = strip.routes.includes(target.busId);
        const nextVal = resolveBoolTrigger(has);
        if (nextVal !== null && nextVal !== has) {
          dispatch(
            toggleStripRoute({ stripId: target.stripId, busId: target.busId })
          );
          const nextStrips = latestMixer.strips.map((s) =>
            s.id === target.stripId
              ? {
                  ...s,
                  routes: nextVal
                    ? [...s.routes, target.busId as string]
                    : s.routes.filter((r) => r !== target.busId),
                }
              : s
          );
          mixerRef.current = { ...latestMixer, strips: nextStrips };
          pushMixerStateImmediateRef.current(nextStrips, latestMixer.buses);
        }
        return;
      }

      if (target.kind === "mixer.bus.mute" && target.busId) {
        const bus = latestMixer.buses.find((b) => b.id === target.busId);
        if (!bus) return;
        const nextVal = resolveBoolTrigger(bus.muted);
        if (nextVal !== null && nextVal !== bus.muted) {
          dispatch(
            updateMixerBus({ id: target.busId, patch: { muted: nextVal } })
          );
          const nextBuses = latestMixer.buses.map((b) =>
            b.id === target.busId ? { ...b, muted: nextVal } : b
          );
          mixerRef.current = { ...latestMixer, buses: nextBuses };
          pushMixerStateImmediateRef.current(latestMixer.strips, nextBuses);
        }
        return;
      }

      if (target.kind === "soundboard.play" && target.soundId) {
        const sound = soundboardRef.current.sounds.find(
          (s) => s.uuid === target.soundId
        );
        if (!sound) return;
        if (edge === "press") {
          playSoundboardItem(sound);
        } else if (edge === "release" && triggerMode === "hold") {
          stopSoundboardItem(sound.uuid);
        }
        return;
      }

      if (
        target.kind === "graph.param" &&
        target.graphId &&
        target.nodeId &&
        target.paramName
      ) {
        const savedGraph = dashboardRef.current.graphs.find(
          (g) => g.id === target.graphId
        );
        const savedNode = savedGraph?.nodes.find((n) => n.id === target.nodeId);
        const savedParam = savedNode?.instance?.parameters?.find(
          (p) => p.name === target.paramName
        );
        const currentBool = (savedParam?.value ?? 0) >= 0.5;
        const toggled = resolveBoolTrigger(currentBool);
        if (toggled !== null) {
          const nextVal = toggled ? 1 : 0;
          dispatch(
            updateSavedGraphNodeParameter({
              graphId: target.graphId,
              nodeId: target.nodeId,
              paramName: target.paramName,
              value: nextVal,
            })
          );
          if (graphRef.current.editGraph.id === target.graphId) {
            dispatch(
              updateNodeParameter({
                nodeId: target.nodeId,
                paramName: target.paramName,
                value: nextVal,
              })
            );
          }
          pushParamRef.current(
            `${target.graphId}.${target.nodeId}`,
            target.paramName,
            nextVal
          );
        }
      }
    },
    [dispatch, playSoundboardItem, stopSoundboardItem]
  );

  // Stream native OS MIDI inputs directly from the audio engine so hardware controllers
  // (e.g. Korg nano. slider) work reliably in packaged Electron builds and alongside
  // multi-client Windows 11 MidiSrv apps like VoiceMeeter.
  useEffect(() => {
    if (isAuxiliaryWindow || !ducks.isRunning || !audioClientReady || !window.ducksApi) {
      services.audio.StreamMidiEventsStop();
      midiService.setNativeBridge(null);
      return;
    }

    const startNativeMidiStream = () => {
      services.audio.registerMidiEventCallbacks({
        onData: (data) => {
          if (data?.hasDevicesSnapshot) {
            midiService.applyNativeDevices(data.devices ?? []);
          }
          if (data?.data) {
            midiService.handleNativePacket(data.deviceName ?? "", data.data);
          }
        },
        onError: (err) => {
          const msg = err?.message || err?.code || "MIDI stream unavailable";
          dispatch(addDucksLog(`Native MIDI stream error: ${msg}`));
          midiService.setNativeBridge(null);
          void midiService.initialize();
        },
      });
      services.audio.StreamMidiEvents();
    };

    midiService.setNativeBridge(startNativeMidiStream);
    startNativeMidiStream();

    return () => {
      services.audio.StreamMidiEventsStop();
      midiService.setNativeBridge(null);
    };
  }, [audioClientReady, dispatch, ducks.isRunning, isAuxiliaryWindow]);

  // Keep saved hardware MIDI mappings live across Mixer, Soundboard, Patchbay, and tray.
  const midiMappingCount = Object.keys(midi?.mappings ?? {}).length;
  const midiEnabled = midi?.enabled ?? true;

  useEffect(() => {
    if (isAuxiliaryWindow || !midiEnabled || midiMappingCount === 0) {
      return;
    }
    void midiService.initialize();
  }, [isAuxiliaryWindow, midiEnabled, midiMappingCount]);

  useEffect(() => {
    if (isAuxiliaryWindow) {
      return;
    }
    let mixerTimer: number | null = null;
    let pendingMixerState: {
      enabled: boolean;
      strips: typeof mixerRef.current.strips;
      buses: typeof mixerRef.current.buses;
    } | null = null;
    let paramTimer: number | null = null;
    const pendingParams = new Map<
      string,
      { nodePath: string; paramName: string; value: number }
    >();

    const flushMixer = () => {
      mixerTimer = null;
      const latest = pendingMixerState;
      pendingMixerState = null;
      if (!latest || !ducksRef.current.isRunning || !latest.enabled) {
        return;
      }
      void services.audio.SetMixerState({ state: latest }).catch(() => {
        // Ignore transient gRPC errors during rapid slider sweeps.
      });
    };

    const flushParams = () => {
      paramTimer = null;
      const entries = Array.from(pendingParams.values());
      pendingParams.clear();
      if (!ducksRef.current.isRunning) {
        return;
      }
      for (const item of entries) {
        void services.audio
          .SetPluginParameter({
            nodeId: item.nodePath,
            parameter: { name: item.paramName, value: item.value },
          })
          .catch(() => {
            // Ignore transient gRPC errors during rapid knob sweeps.
          });
      }
    };

    const queueMixerPush = (
      strips: typeof mixerRef.current.strips,
      buses: typeof mixerRef.current.buses,
      immediate = false
    ) => {
      if (!ducksRef.current.isRunning || !mixerRef.current.enabled) {
        return;
      }
      pendingMixerState = { enabled: true, strips, buses };
      if (immediate) {
        if (mixerTimer !== null) {
          window.clearTimeout(mixerTimer);
          mixerTimer = null;
        }
        flushMixer();
        return;
      }
      if (mixerTimer === null) {
        mixerTimer = window.setTimeout(flushMixer, 25);
      }
    };

    const queueParamPush = (
      nodePath: string,
      paramName: string,
      value: number
    ) => {
      pendingParams.set(`${nodePath}:${paramName}`, {
        nodePath,
        paramName,
        value,
      });
      if (paramTimer === null) {
        paramTimer = window.setTimeout(flushParams, 25);
      }
    };

    pushMixerStateImmediateRef.current = (strips, buses) => {
      queueMixerPush(strips, buses, true);
    };
    pushParamRef.current = queueParamPush;

    const unsubscribe = midiService.subscribeControl((event) => {
      const latestMidi = midiRef.current;
      if (latestMidi?.enabled === false) {
        return;
      }
      const mappings = Object.values(latestMidi?.mappings ?? {});
      if (mappings.length === 0) {
        return;
      }

      let nextStrips = mixerRef.current.strips;
      let nextBuses = mixerRef.current.buses;
      let mixerChangedContinuous = false;

      for (const mapping of mappings) {
        if (!doesEventMatchMapping(event, mapping)) {
          continue;
        }
        const { target } = mapping;
        const triggerMode = mapping.triggerMode ?? "toggle";
        const edge = event.edge ?? "none";
        const invert = Boolean(mapping.invert);

        if (target.kind === "mixer.strip.gain" && target.stripId) {
          const nextDb = Math.min(
            12,
            Math.max(
              -60,
              midiValueToRange(
                event.normalized,
                mapping.minValue,
                mapping.maxValue,
                invert,
                0.5
              )
            )
          );
          const idx = nextStrips.findIndex((s) => s.id === target.stripId);
          if (idx >= 0 && nextStrips[idx].gainDb !== nextDb) {
            dispatch(
              updateMixerStrip({
                id: target.stripId,
                patch: { gainDb: nextDb },
              })
            );
            nextStrips = nextStrips.map((s) =>
              s.id === target.stripId ? { ...s, gainDb: nextDb } : s
            );
            mixerChangedContinuous = true;
          }
        } else if (target.kind === "mixer.bus.gain" && target.busId) {
          const nextDb = Math.min(
            12,
            Math.max(
              -60,
              midiValueToRange(
                event.normalized,
                mapping.minValue,
                mapping.maxValue,
                invert,
                0.5
              )
            )
          );
          const idx = nextBuses.findIndex((b) => b.id === target.busId);
          if (idx >= 0 && nextBuses[idx].gainDb !== nextDb) {
            dispatch(
              updateMixerBus({ id: target.busId, patch: { gainDb: nextDb } })
            );
            nextBuses = nextBuses.map((b) =>
              b.id === target.busId ? { ...b, gainDb: nextDb } : b
            );
            mixerChangedContinuous = true;
          }
        } else if (
          target.kind === "graph.param" &&
          event.kind !== "note" &&
          target.graphId &&
          target.nodeId &&
          target.paramName
        ) {
          const nextVal = midiValueToRange(
            event.normalized,
            mapping.minValue,
            mapping.maxValue,
            invert
          );
          dispatch(
            updateSavedGraphNodeParameter({
              graphId: target.graphId,
              nodeId: target.nodeId,
              paramName: target.paramName,
              value: nextVal,
            })
          );
          if (graphRef.current.editGraph.id === target.graphId) {
            dispatch(
              updateNodeParameter({
                nodeId: target.nodeId,
                paramName: target.paramName,
                value: nextVal,
              })
            );
          }
          queueParamPush(
            `${target.graphId}.${target.nodeId}`,
            target.paramName,
            nextVal
          );
        } else {
          executeTriggerTarget(target, triggerMode, edge, invert);
        }
      }

      if (mixerChangedContinuous) {
        queueMixerPush(nextStrips, nextBuses, false);
      }
    });

    return () => {
      unsubscribe();
      if (mixerTimer !== null) {
        window.clearTimeout(mixerTimer);
      }
      if (paramTimer !== null) {
        window.clearTimeout(paramTimer);
      }
    };
  }, [dispatch, executeTriggerTarget, isAuxiliaryWindow]);

  const handleToggleEngine = useCallback(() => {
    if (ducksRef.current.isStarted || ducksRef.current.isRunning) {
      services.processRunner.stop();
    } else {
      services.processRunner.setExecConfig(
        settingsRef.current.ducks.exe,
        settingsRef.current.ducks.configPath
      );
      services.processRunner.start();
    }
  }, []);

  const handleToggleBypassActive = useCallback(() => {
    const latestDashboard = dashboardRef.current;
    const latestDucks = ducksRef.current;
    const active = latestDashboard.graphs.find(
      (g) => g.id === latestDashboard.currentlyRunning
    );
    if (!active) return;
    const builtins = (active.nodes ?? []).filter((n) =>
      isBuiltinDucksPlugin(n.instance)
    );
    if (builtins.length === 0) return;
    const currentlyBypassed = builtins.every((n) => {
      const bp = n.instance?.parameters?.find((p) => p.name === "Bypass");
      return (bp?.value ?? 0) >= 0.5;
    });
    const nextVal = currentlyBypassed ? 0 : 1;
    for (const node of builtins) {
      dispatch(
        updateSavedGraphNodeParameter({
          graphId: active.id,
          nodeId: node.id,
          paramName: "Bypass",
          value: nextVal,
        })
      );
      if (latestDucks.isRunning) {
        void services.audio.SetPluginParameter({
          nodeId: `${active.id}.${node.id}`,
          parameter: { name: "Bypass", value: nextVal },
        });
      }
    }
  }, [dispatch]);

  const handleToggleMuteActive = useCallback(() => {
    const latestDucks = ducksRef.current;
    if (latestDucks.isRunning) {
      void services.audio.SetMasterGain(0);
    }
  }, []);

  const handleSelectPresetById = useCallback(
    (presetId: string) => {
      const preset = STARTER_PRESETS.find((p) => p.graph.id === presetId);
      if (!preset) return;
      dispatch(upsertSavedGraph(preset.graph));
      if (ducksRef.current.isRunning) {
        void dispatch(createAndEnable(preset.graph));
      } else {
        dispatch(setCurrentlyRunningGraph(preset.graph.id));
      }
    },
    [dispatch, playSoundboardItem, stopSoundboardItem]
  );

  // Handle engine start/stop/mute/bypass/preset requests from the system tray.
  useEffect(() => {
    if (isAuxiliaryWindow || !window.ducksApi?.tray) {
      return;
    }
    const cleanups: Array<() => void> = [];
    if (window.ducksApi.tray.onToggleEngineRequest) {
      cleanups.push(
        window.ducksApi.tray.onToggleEngineRequest(handleToggleEngine)
      );
    }
    if (window.ducksApi.tray.onToggleMuteRequest) {
      cleanups.push(
        window.ducksApi.tray.onToggleMuteRequest(handleToggleMuteActive)
      );
    }
    if (window.ducksApi.tray.onToggleBypassRequest) {
      cleanups.push(
        window.ducksApi.tray.onToggleBypassRequest(handleToggleBypassActive)
      );
    }
    if (window.ducksApi.tray.onSelectPresetRequest) {
      cleanups.push(
        window.ducksApi.tray.onSelectPresetRequest(handleSelectPresetById)
      );
    }
    return () => {
      for (const cleanup of cleanups) {
        cleanup();
      }
    };
  }, [
    isAuxiliaryWindow,
    handleToggleEngine,
    handleToggleMuteActive,
    handleToggleBypassActive,
    handleSelectPresetById,
  ]);

  useEffect(() => {
    voiceHandlersRef.current = {
      mute: handleToggleMuteActive,
      bypass: handleToggleBypassActive,
      cyclePreset: () => {
        const idx = STARTER_PRESETS.findIndex(
          (p) => p.graph.id === dashboardRef.current.currentlyRunning
        );
        const next = STARTER_PRESETS[(idx + 1) % STARTER_PRESETS.length];
        if (next) {
          handleSelectPresetById(next.graph.id);
        }
      },
    };
  }, [handleToggleMuteActive, handleToggleBypassActive, handleSelectPresetById]);

  // Register unified keyboard hotkeys (in-window + Electron background uiohook + Hold release).
  const midiHotkeys = midi?.hotkeys;
  useEffect(() => {
    if (isAuxiliaryWindow) {
      return;
    }

    const enabledHotkeys = midiEnabled
      ? Object.values(midiHotkeys ?? {}).filter(
          (hk) =>
            hk.enabled !== false &&
            hk.binding?.events &&
            hk.binding.events.length > 0
        )
      : [];

    const lastFiredAt = new Map<string, number>();
    const heldHotkeys = new Set<string>();
    const shouldFireDedup = (id: string): boolean => {
      const now = Date.now();
      const prev = lastFiredAt.get(id) ?? 0;
      if (now - prev < 80) {
        return false;
      }
      lastFiredAt.set(id, now);
      return true;
    };

    const isEditableTarget = (el: EventTarget | null): boolean => {
      if (!(el instanceof HTMLElement)) {
        return false;
      }
      if (el.isContentEditable) {
        return true;
      }
      const tag = el.tagName;
      return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
    };

    const kb = window.ducksApi?.keybinding;
    const registeredNativeCodes: Array<{ codes: number[]; key: string }> = [];
    if (kb) {
      for (const hk of enabledHotkeys) {
        const codes = hk.binding.events
          .map((e) => services.keybinding.convertEventToNative(e))
          .filter((c) => c > 0);
        if (codes.length > 0) {
          kb.register(codes, hk.binding.events);
          registeredNativeCodes.push({ codes, key: codes.join(",") });
        }
      }
    }

    const unsubscribeNative = kb
      ? kb.onEvent((payload) => {
          if (isControlLearnListening()) {
            return;
          }
          const pressedKey = (payload.webEvents ?? [])
            .map((e) => services.keybinding.convertEventToNative(e))
            .filter((c) => c > 0)
            .join(",");
          if (!pressedKey) return;
          if (midiRef.current?.enabled !== false) {
            for (const hk of enabledHotkeys) {
              const codesKey = hk.binding.events
                .map((e) => services.keybinding.convertEventToNative(e))
                .filter((c) => c > 0)
                .join(",");
              if (
                codesKey &&
                codesKey === pressedKey &&
                shouldFireDedup(hk.id)
              ) {
                executeTriggerTarget(
                  hk.target,
                  hk.triggerMode ?? "toggle",
                  "press",
                  Boolean(hk.invert)
                );
              }
            }
          }

          // Handle global Win32 Soundboard hotkeys (Stop All + sound clips) on every screen and in the background.
          const sbKeyMap = soundboardRef.current.keyMap;
          const stopBinding = sbKeyMap[SOUND_STOP_ALL];
          if (stopBinding?.events?.length) {
            const stopCodesKey = stopBinding.events
              .map((e) => services.keybinding.convertEventToNative(e))
              .filter((c) => c > 0)
              .join(",");
            if (
              stopCodesKey &&
              stopCodesKey === pressedKey &&
              shouldFireSoundboardHotkey(SOUND_STOP_ALL)
            ) {
              stopAllSoundboardItems();
              return;
            }
          }
          for (const sound of soundboardRef.current.sounds) {
            const soundKey = generateSoundKey(sound.uuid);
            const binding = sbKeyMap[soundKey];
            if (!binding?.events?.length) continue;
            const bindingCodesKey = binding.events
              .map((e) => services.keybinding.convertEventToNative(e))
              .filter((c) => c > 0)
              .join(",");
            if (
              bindingCodesKey &&
              bindingCodesKey === pressedKey &&
              shouldFireSoundboardHotkey(soundKey)
            ) {
              playSoundboardItem(sound);
              return;
            }
          }
        })
      : null;

    const onKeyDown = (event: KeyboardEvent) => {
      if (
        midiRef.current?.enabled === false ||
        isControlLearnListening() ||
        event.repeat
      ) {
        return;
      }
      const hasModifierOrFunctionOrMedia =
        event.ctrlKey ||
        event.altKey ||
        event.metaKey ||
        /^F\d+$/.test(event.code) ||
        /^(Media|AudioVolume)/.test(event.code);
      if (isEditableTarget(event.target) && !hasModifierOrFunctionOrMedia) {
        return;
      }
      const currentList = Object.values(midiRef.current?.hotkeys ?? {});
      for (const hk of currentList) {
        if (hk.enabled === false) continue;
        if (!matchesKeyBinding(hk.binding, event)) continue;
        if (!shouldFireDedup(hk.id)) continue;
        if (hk.triggerMode === "hold") {
          heldHotkeys.add(hk.id);
        }
        executeTriggerTarget(
          hk.target,
          hk.triggerMode ?? "toggle",
          "press",
          Boolean(hk.invert)
        );
      }
    };

    const onKeyUp = (event: KeyboardEvent) => {
      if (heldHotkeys.size === 0) {
        return;
      }
      const currentMap = midiRef.current?.hotkeys ?? {};
      for (const id of Array.from(heldHotkeys)) {
        const hk = currentMap[id];
        if (!hk) {
          heldHotkeys.delete(id);
          continue;
        }
        const events = hk.binding?.events ?? [];
        const trigger = events[events.length - 1];
        if (trigger && event.code === trigger.code) {
          heldHotkeys.delete(id);
          executeTriggerTarget(
            hk.target,
            hk.triggerMode ?? "toggle",
            "release",
            Boolean(hk.invert)
          );
        }
      }
    };

    const onBlur = () => {
      if (heldHotkeys.size === 0) {
        return;
      }
      const currentMap = midiRef.current?.hotkeys ?? {};
      for (const id of Array.from(heldHotkeys)) {
        heldHotkeys.delete(id);
        const hk = currentMap[id];
        if (hk) {
          executeTriggerTarget(
            hk.target,
            hk.triggerMode ?? "toggle",
            "release",
            Boolean(hk.invert)
          );
        }
      }
    };

    window.addEventListener("keydown", onKeyDown, false);
    window.addEventListener("keyup", onKeyUp, false);
    window.addEventListener("blur", onBlur);

    return () => {
      window.removeEventListener("keydown", onKeyDown, false);
      window.removeEventListener("keyup", onKeyUp, false);
      window.removeEventListener("blur", onBlur);
      if (unsubscribeNative) {
        unsubscribeNative();
      }
      if (kb) {
        for (const entry of registeredNativeCodes) {
          kb.unregister(entry.codes);
        }
      }
    };
  }, [
    executeTriggerTarget,
    isAuxiliaryWindow,
    midiEnabled,
    midiHotkeys,
    playSoundboardItem,
    shouldFireSoundboardHotkey,
    stopAllSoundboardItems,
  ]);

  // Auto-open the onboarding wizard once on first launch in Electron.
  useEffect(() => {
    if (hasCheckedOnboardingRef.current || isAuxiliaryWindow) {
      return;
    }
    hasCheckedOnboardingRef.current = true;
    if (
      Boolean(window.ducksApi) &&
      !settings.ducks.onboardingCompleted &&
      dashboard.graphs.length === 0
    ) {
      setOnboardingOpen(true);
    }
  }, [
    isAuxiliaryWindow,
    settings.ducks.onboardingCompleted,
    dashboard.graphs.length,
  ]);

  // When cloud accounts are disabled (production local-first builds), always run in local offline mode.
  useEffect(() => {
    if (
      !isAuxiliaryWindow &&
      !cloudAccountsEnabled &&
      (!auth.isLoggedIn || !auth.isOffline || auth.isDemo || auth.token !== "")
    ) {
      dispatch(continueOffline());
    }
  }, [
    isAuxiliaryWindow,
    cloudAccountsEnabled,
    auth.isLoggedIn,
    auth.isOffline,
    auth.isDemo,
    auth.token,
    dispatch,
  ]);

  // Keep Firebase ID tokens fresh in Redux and REST services automatically.
  useEffect(() => {
    if (
      isAuxiliaryWindow ||
      !cloudAccountsEnabled ||
      !isFirebaseAuthEnabled() ||
      auth.isOffline ||
      auth.isDemo
    ) {
      return;
    }
    const firebaseAuth = new FirebaseAuthService();
    return firebaseAuth.subscribeToTokenChanges((session) => {
      if (!session) {
        if (auth.authProvider === "firebase" && auth.isLoggedIn) {
          services.auth.setAccessToken("");
          services.graph.setAccessToken("");
          dispatch(logoutUser());
        }
        return;
      }
      services.auth.setAccessToken(session.token);
      services.graph.setAccessToken(session.token);
      dispatch(setAuthUserToken(session.token));
      dispatch(setEmailVerified(session.emailVerified));
      dispatch(
        syncAuthUserProfile({
          email: session.email,
          username: session.username,
          photoURL: session.photoURL,
        })
      );
    });
  }, [
    isAuxiliaryWindow,
    cloudAccountsEnabled,
    auth.authProvider,
    auth.isLoggedIn,
    auth.isOffline,
    auth.isDemo,
    dispatch,
  ]);

  // Sync cloud chains and favorites once per signed-in cloud session.
  useEffect(() => {
    if (isAuxiliaryWindow || !cloudAccountsEnabled) {
      return;
    }
    if (!auth.isLoggedIn || auth.isOffline || auth.isDemo || !auth.token) {
      syncedCloudSessionRef.current = "";
      return;
    }
    const sessionKey = auth.user.uuid || auth.email || "signed-in";
    if (syncedCloudSessionRef.current === sessionKey) {
      return;
    }
    syncedCloudSessionRef.current = sessionKey;
    void dispatch(syncCloudChains());
  }, [
    isAuxiliaryWindow,
    cloudAccountsEnabled,
    auth.isLoggedIn,
    auth.isOffline,
    auth.isDemo,
    auth.token,
    auth.user.uuid,
    auth.email,
    dispatch,
  ]);

  const openChainByUuid = useCallback(
    async (uuid: string) => {
      const trimmed = uuid.trim();
      if (!isValidChainId(trimmed)) {
        dispatch(
          addGraphMessage({
            severity: "error",
            text: "Invalid shared chain link.",
          })
        );
        return;
      }

      let owned = null;
      try {
        const res = await services.graph.readPublicGraph(trimmed);
        owned = res?.graph ?? null;
      } catch {
        if (!authRef.current.isOffline && authRef.current.token) {
          try {
            const res = await services.graph.readGraph(trimmed);
            owned = res?.graph ?? null;
          } catch {
            owned = null;
          }
        }
      }

      if (!owned?.graph) {
        dispatch(
          addGraphMessage({
            severity: "error",
            text: `Could not load shared chain (${trimmed}). It may be private or removed.`,
          })
        );
        if (cloudAccountsEnabled) {
          navigate("/search");
        }
        return;
      }

      dispatch(setEditGraph(protoToGraph(owned.graph)));
      dispatch(setOwnedGraph(owned));
      dispatch(
        addGraphMessage({
          severity: "success",
          text: `Loaded "${owned.name || owned.graph.id || trimmed}" from share link.`,
        })
      );
      navigate("/graph");
    },
    [cloudAccountsEnabled, dispatch, navigate]
  );

  const handleDeepLinkUrl = useCallback(
    (rawUrl: string) => {
      const parsed = parseDucksDeepLink(rawUrl);
      if (!parsed) {
        return;
      }
      if (parsed.kind === "discover") {
        if (!cloudAccountsEnabled) {
          return;
        }
        navigate(
          parsed.creator
            ? `/search?creator=${encodeURIComponent(parsed.creator)}`
            : "/search"
        );
        return;
      }
      void openChainByUuid(parsed.uuid);
    },
    [cloudAccountsEnabled, navigate, openChainByUuid]
  );

  useEffect(() => {
    if (isAuxiliaryWindow) {
      return;
    }
    const appApi = window.ducksApi?.app;
    if (!appApi) {
      return;
    }
    if (typeof appApi.consumePendingDeepLink === "function") {
      void appApi
        .consumePendingDeepLink()
        .then((url) => {
          if (url) {
            handleDeepLinkUrl(url);
          }
        })
        .catch(() => {});
    }
    const unsubscribe =
      typeof appApi.onDeepLink === "function"
        ? appApi.onDeepLink((url) => handleDeepLinkUrl(url))
        : undefined;
    return () => {
      unsubscribe?.();
    };
  }, [handleDeepLinkUrl, isAuxiliaryWindow]);

  // Pre-fill the freshly built audio engine path and config when launched via `bazel run //:dev`.
  useEffect(() => {
    if (isAuxiliaryWindow) {
      return;
    }
    const getDefaults = window.ducksApi?.process?.getDefaults;
    if (typeof getDefaults !== "function") {
      return;
    }
    const defaults = getDefaults();
    const { configPath, engines } = defaults;
    const preferredVariant =
      settings.ducks.engineVariant ?? engines?.activeDefault ?? "native";
    const resolvedExe =
      (preferredVariant && engines?.[preferredVariant]) || defaults.exe;
    if (resolvedExe) {
      dispatch(setExePath(resolvedExe));
    }
    if (configPath) {
      dispatch(setConfigPath(configPath));
    }
    if (resolvedExe || configPath) {
      services.processRunner.setExecConfig(
        resolvedExe || settings.ducks.exe,
        configPath || settings.ducks.configPath
      );
    }
    if (
      settings.ducks.autoStartEngine !== false &&
      window.ducksApi?.process &&
      !window.ducksApi.process.isRunning()
    ) {
      services.processRunner.start();
    }
    // Intentionally run once on mount so user edits in Settings are not overwritten.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dispatch]);

  // Auto-connect to an already-running external audio engine if one is listening.
  useEffect(() => {
    if (isAuxiliaryWindow || !window.ducksApi || ducks.isRunning) {
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        await services.audio.initialize(settings.ducks.endpoints.audio);
        const res = await services.audio.CurrentAudioDevice();
        if (cancelled) {
          return;
        }
        setAudioClientReady(true);
        dispatch(toggleDucksIsStarted(true));
        dispatch(toggleDucksIsRunning(true));
        if (res?.device) {
          dispatch(setAudioDevice(res.device));
        }
        void dispatch(fetchGraphs());
        void dispatch(listPlugins());
      } catch {
        // Ignore when no external audio engine is listening yet.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [dispatch, ducks.isRunning, isAuxiliaryWindow, settings.ducks.endpoints.audio]);

  const handleCheckForUpdates = useCallback(async (isManual = false) => {
    const updater = window.ducksApi?.updater;
    if (!updater) {
      if (isManual) {
        setUpdateStatus((prev) => ({
          ...prev,
          phase: "up-to-date",
          message: "Running in web/unmanaged mode",
          isManagedInstall: false,
        }));
        setUpdateDialogOpen(true);
      }
      return;
    }

    if (isManual) {
      setUpdateDialogOpen(true);
    }

    try {
      const result = await updater.check();
      if (result.status) {
        setUpdateStatus(result.status);
      }
      if (isManual && (result.updateAvailable || result.error)) {
        setUpdateDialogOpen(true);
      }
    } catch (err) {
      setUpdateStatus((prev) => ({
        ...prev,
        phase: "error",
        error: err instanceof Error ? err.message : String(err),
        message: "Could not check for updates",
      }));
    }
  }, []);

  const handleDownloadUpdate = useCallback(async () => {
    const updater = window.ducksApi?.updater;
    if (!updater) {
      return;
    }
    try {
      const result = await updater.download();
      if (result) {
        setUpdateStatus(result);
      }
    } catch (err) {
      setUpdateStatus((prev) => ({
        ...prev,
        phase: "error",
        error: err instanceof Error ? err.message : String(err),
        message: "Download failed — please try again later",
      }));
    }
  }, []);

  const handleApplyUpdate = useCallback(async () => {
    const updater = window.ducksApi?.updater;
    if (!updater) {
      return;
    }
    try {
      await updater.apply();
    } catch (err) {
      setUpdateStatus((prev) => ({
        ...prev,
        phase: "error",
        error: err instanceof Error ? err.message : String(err),
        message: "Failed to apply update",
      }));
    }
  }, []);

  useEffect(() => {
    if (isAuxiliaryWindow) {
      return;
    }
    const updater = window.ducksApi?.updater;
    if (!updater) {
      return;
    }

    let mounted = true;

    updater
      .getVersion()
      .then((v) => {
        if (mounted && v) {
          setUpdateStatus((prev) => ({ ...prev, currentVersion: v }));
        }
      })
      .catch(() => {});

    updater
      .getStatus()
      .then((status) => {
        if (mounted && status) {
          setUpdateStatus(status);
        }
      })
      .catch(() => {});

    const unsubscribeStatus = updater.onStatus((status) => {
      if (mounted && status) {
        setUpdateStatus(status);
      }
    });

    const unsubscribeProgress = updater.onProgress(({ progress }) => {
      if (mounted && typeof progress === "number") {
        setUpdateStatus((prev) => ({ ...prev, progress }));
      }
    });

    void handleCheckForUpdates(false);
    const interval = window.setInterval(() => {
      void handleCheckForUpdates(false);
    }, 60 * 60 * 1000);

    return () => {
      mounted = false;
      window.clearInterval(interval);
      unsubscribeStatus();
      unsubscribeProgress();
    };
  }, [handleCheckForUpdates, isAuxiliaryWindow]);

  if (isSplashRoute) {
    return <UpdateSplash />;
  }

  if (isTrayRoute) {
    return <TrayPopover />;
  }

  return (
    <MidiProvider>
      <StyledRoot>
        <TopBar
          updateStatus={updateStatus}
          onOpenUpdateDialog={() => setUpdateDialogOpen(true)}
          onToggleEngine={window.ducksApi?.process ? handleToggleEngine : undefined}
        />
      <Box
        sx={{
          display: "flex",
          flexDirection: "row",
          flexGrow: 1,
          minHeight: 0,
          backgroundColor: DECK_COLORS.shell,
        }}
      >
        {showShell && (
          <Box
            sx={{
              width: "78px",
              flexShrink: 0,
              backgroundColor: DECK_COLORS.shell,
              display: "flex",
              flexDirection: "column",
            }}
          >
            <SideBar
              isRunning={ducks.isRunning}
              isDemo={cloudAccountsEnabled && auth.isDemo}
              cloudAccountsEnabled={cloudAccountsEnabled}
              userPhotoURL={
                auth.isLoggedIn && !auth.isOffline
                  ? auth.user.photoURL
                  : undefined
              }
              userInitials={getUserInitials(auth.user.username, auth.email)}
            />
          </Box>
        )}
        <Box
          sx={{
            flexGrow: 1,
            minWidth: 0,
            minHeight: 0,
            display: "flex",
            flexDirection: "column",
            backgroundColor: DECK_COLORS.canvas,
            borderTopLeftRadius: showShell ? "16px" : 0,
            borderTop: showShell
              ? "1px solid rgba(148, 163, 184, 0.18)"
              : "none",
            borderLeft: showShell
              ? "1px solid rgba(148, 163, 184, 0.18)"
              : "none",
            overflow: "hidden",
          }}
        >
          <Box
            data-testid="app-scroll-viewport"
            sx={{
              flexGrow: 1,
              minHeight: 0,
              overflow: "auto",
              scrollbarGutter: "stable",
            }}
          >
            <MidiPanel />
            <Routes>
              <Route path="/" element={<Navigate replace to="/dashboard" />} />
              <Route
                path="/dashboard"
                element={
                  <AuthRoute>
                    <Dashboard onOpenSetupWizard={() => setOnboardingOpen(true)} />
                  </AuthRoute>
                }
              />
              <Route
                path="/mixer"
                element={
                  <AuthRoute>
                    <Mixer onOpenSetupWizard={() => setOnboardingOpen(true)} />
                  </AuthRoute>
                }
              />
              <Route
                path="/graph"
                element={
                  <AuthRoute>
                    <GraphEditor />
                  </AuthRoute>
                }
              />
              <Route
                path="/soundboard"
                element={
                  <AuthRoute>
                    <Soundboard />
                  </AuthRoute>
                }
              />
              <Route
                path="/plugins"
                element={
                  <AuthRoute>
                    <PluginStore />
                  </AuthRoute>
                }
              />
              <Route
                path="/chain/:uuid"
                element={<ChainDeepLinkRoute onOpenChain={openChainByUuid} />}
              />
              <Route
                path="/search"
                element={
                  cloudAccountsEnabled ? (
                    <AuthRoute>
                      <Search />
                    </AuthRoute>
                  ) : (
                    <Navigate replace to="/dashboard" />
                  )
                }
              />
              <Route
                path="/settings/*"
                element={
                  <AuthRoute>
                    <Settings
                      updateStatus={updateStatus}
                      onCheckForUpdates={() => void handleCheckForUpdates(true)}
                      onOpenUpdateDialog={() => setUpdateDialogOpen(true)}
                      onOpenSetupWizard={() => setOnboardingOpen(true)}
                    />
                  </AuthRoute>
                }
              />
              <Route
                path="/account"
                element={
                  cloudAccountsEnabled ? (
                    <AuthRoute>
                      <Account />
                    </AuthRoute>
                  ) : (
                    <Navigate replace to="/dashboard" />
                  )
                }
              />
              <Route
                path="/login"
                element={
                  cloudAccountsEnabled ? (
                    <LoginRegister />
                  ) : (
                    <Navigate replace to="/dashboard" />
                  )
                }
              />
              <Route path="/splash" element={<UpdateSplash />} />
              <Route path="/tray" element={<TrayPopover />} />
              <Route path="*" element={<Navigate replace to="/dashboard" />} />
            </Routes>
          </Box>
        </Box>
      </Box>

      <UpdateDialog
        open={updateDialogOpen}
        status={updateStatus}
        onClose={() => setUpdateDialogOpen(false)}
        onDownload={() => void handleDownloadUpdate()}
        onApply={() => void handleApplyUpdate()}
        onCheckAgain={() => void handleCheckForUpdates(true)}
      />

      {!isAuxiliaryWindow && (
        <OnboardingWizard
          open={onboardingOpen}
          onClose={() => {
            dispatch(setOnboardingCompleted(true));
            setOnboardingOpen(false);
          }}
        />
      )}
      </StyledRoot>
    </MidiProvider>
  );
};

export default Root;
