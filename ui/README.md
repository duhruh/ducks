# Ducks

You know for audio.

### gRPC and electron

The problem is that grpc-node hasn't published the correct prebuilt binaries.
You need to compare the version of electron you're trying to use vs the version
of gRPC.
https://github.com/grpc/grpc-node/blob/grpc%401.24.x/.github/workflows/build.yml#L49

// https://github.com/wbkd/react-flow/blob/83383c4a149073b98a7ac7ae47e2fc89f65e9fef/example/src/DragNDrop/dnd.css

spectrum
https://abarrafato.medium.com/building-a-real-time-spectrum-analyzer-plot-using-html5-canvas-web-audio-api-react-46a495a06cbf

https://forum.juce.com/t/how-to-get-the-frequency-from-fft-data/21422/3
https://docs.juce.com/master/tutorial_spectrum_analyser.html
https://docs.juce.com/master/tutorial_simple_fft.html

https://community.cantabilesoftware.com/t/popping-sound-when-using-vst-plugins/2050
https://abarrafato.medium.com/building-a-real-time-spectrum-analyzer-plot-using-html5-canvas-web-audio-api-react-46a495a06cbf

pw:secret

pip
https://medium.com/@itielmaimon/how-to-create-a-picture-in-picture-view-in-react-6f419477aca5

mocks
https://kentcdodds.com/blog/stop-mocking-fetch
https://dev.to/epilot/testing-react-with-jest-and-openapi-mocks-8gc

https://ievgeniispitsyn.medium.com/iohook-electron-webpack-integration-53c9fe010bca

```
{"graph":{"uuid":"87fdcf7f-2805-4e9c-b279-f9f997c98537","name":"hello","owner":"fe71431c-b097-4dc3-b578-48cc2e1dfe6e","publish":false,"graph":{"id":"7248373-a70d-667f-34a3-b41efc8aafcb","nodes":[{"id":"audio-input","type":"InputAudio","instance":null,"position":{"x":10,"y":10}},{"id":"audio-output","type":"OutputAudio","instance":null,"position":{"x":500,"y":10}},{"id":"e141e4-373-cf-5ad-aaa24d76f07","type":"Plugin","instance":{"parameters":[{"name":"Thresh","value":0,"defaultValue":0,"label":"dB","numSteps":2147483647,"isDiscrete":false,"isBoolean":false,"isOrientationInverted":false,"isAutomatable":true,"isMetaParameter":false},{"name":"Attack","value":0,"defaultValue":0,"label":"ms","numSteps":2147483647,"isDiscrete":false,"isBoolean":false,"isOrientationInverted":false,"isAutomatable":true,"isMetaParameter":false},{"name":"Release","value":0,"defaultValue":0,"label":"ms","numSteps":2147483647,"isDiscrete":false,"isBoolean":false,"isOrientationInverted":false,"isAutomatable":true,"isMetaParameter":false},{"name":"Pre-open","value":0,"defaultValue":0,"label":"ms","numSteps":2147483647,"isDiscrete":false,"isBoolean":false,"isOrientationInverted":false,"isAutomatable":true,"isMetaParameter":false},{"name":"Hold","value":0,"defaultValue":0,"label":"ms","numSteps":2147483647,"isDiscrete":false,"isBoolean":false,"isOrientationInverted":false,"isAutomatable":true,"isMetaParameter":false},{"name":"Lowpass","value":0,"defaultValue":0,"label":"Hz","numSteps":2147483647,"isDiscrete":false,"isBoolean":false,"isOrientationInverted":false,"isAutomatable":true,"isMetaParameter":false},{"name":"Hipass","value":0,"defaultValue":0,"label":"Hz","numSteps":2147483647,"isDiscrete":false,"isBoolean":false,"isOrientationInverted":false,"isAutomatable":true,"isMetaParameter":false},{"name":"SignIn","value":0,"defaultValue":0,"label":"","numSteps":2147483647,"isDiscrete":false,"isBoolean":false,"isOrientationInverted":false,"isAutomatable":true,"isMetaParameter":false},{"name":"AudIn","value":0,"defaultValue":0,"label":"","numSteps":2147483647,"isDiscrete":false,"isBoolean":false,"isOrientationInverted":false,"isAutomatable":true,"isMetaParameter":false},{"name":"Dry","value":0,"defaultValue":0,"label":"dB","numSteps":2147483647,"isDiscrete":false,"isBoolean":false,"isOrientationInverted":false,"isAutomatable":true,"isMetaParameter":false},{"name":"Wet","value":0,"defaultValue":0,"label":"dB","numSteps":2147483647,"isDiscrete":false,"isBoolean":false,"isOrientationInverted":false,"isAutomatable":true,"isMetaParameter":false},{"name":"Noise","value":0,"defaultValue":0,"label":"dB","numSteps":2147483647,"isDiscrete":false,"isBoolean":false,"isOrientationInverted":false,"isAutomatable":true,"isMetaParameter":false},{"name":"Hystrsis","value":0,"defaultValue":0,"label":"dB","numSteps":2147483647,"isDiscrete":false,"isBoolean":false,"isOrientationInverted":false,"isAutomatable":true,"isMetaParameter":false},{"name":"PreviewF","value":0,"defaultValue":0,"label":"","numSteps":2147483647,"isDiscrete":false,"isBoolean":false,"isOrientationInverted":false,"isAutomatable":true,"isMetaParameter":false},{"name":"RMS size","value":0,"defaultValue":0,"label":"ms","numSteps":2147483647,"isDiscrete":false,"isBoolean":false,"isOrientationInverted":false,"isAutomatable":true,"isMetaParameter":false},{"name":"Usemidi","value":0,"defaultValue":0,"label":"","numSteps":2147483647,"isDiscrete":false,"isBoolean":false,"isOrientationInverted":false,"isAutomatable":true,"isMetaParameter":false},{"name":"MidiNote","value":0,"defaultValue":0,"label":"","numSteps":2147483647,"isDiscrete":false,"isBoolean":false,"isOrientationInverted":false,"isAutomatable":true,"isMetaParameter":false},{"name":"MidiChan","value":0,"defaultValue":0,"label":"","numSteps":2147483647,"isDiscrete":false,"isBoolean":false,"isOrientationInverted":false,"isAutomatable":true,"isMetaParameter":false},{"name":"InvrtWet","value":0,"defaultValue":0,"label":"","numSteps":2147483647,"isDiscrete":false,"isBoolean":false,"isOrientationInverted":false,"isAutomatable":true,"isMetaParameter":false}],"name":"reagate-standalone","descriptiveName":"ReaGate (ReaPlugs Edition)","pluginFormatName":"VST","category":"Effect","manufacturerName":"Cockos","version":"1.1.0.0","fileOrIdentifier":"C:\\Program Files\\Steinberg\\VstPlugins\\ReaPlugs\\reagate-standalone.dll","id":1919248244,"isInstrument":false,"numInputChannels":4,"numOutputChannels":2,"hasSharedContainer":false,"acceptsMidi":true,"producesMidi":true,"state":""},"position":{"x":720,"y":394.28571428571433}}],"connections":[]},"createdAt":"2021-11-13T22:44:30.267162Z","updatedAt":"2021-11-13T22:45:08.165685034Z","deletedAt":"0001-01-01T00:00:00Z"}}
```

prod
https://stackoverflow.com/questions/71329099/electron-react-app-routing-returns-blank-page-in-production

https://github.com/remix-run/react-router/discussions/8753
