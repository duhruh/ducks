#include "grpc_spectrum_analyser_streamer.h"
#include "spectrum_analyser_slicer.h"

namespace ducks
{
    GrpcSpectrumAnalyserStreamer::GrpcSpectrumAnalyserStreamer(
        grpc::ServerWriter<audio::proto::v1::audio::SpectrumAnalyserResponse> *w)
        : writer(w)
    {
    }

    void GrpcSpectrumAnalyserStreamer::streamAudio(float *buffer)
    {
        if (writer == nullptr || buffer == nullptr)
        {
            return;
        }

        audio::proto::v1::audio::SpectrumAnalyserResponse p;
        for (int i = 0; i < SpectrumAnalyserSlicer::scopeSize; i++)
        {
            p.add_data(buffer[i]);
        }
        writer->Write(p);
    }
} // namespace ducks
