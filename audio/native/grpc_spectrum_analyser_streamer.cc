#include "audio/native/grpc_spectrum_analyser_streamer.h"

#include "audio/native/spectrum_analyser_slicer.h"

namespace ducks::native
{
    GrpcSpectrumAnalyserStreamer::GrpcSpectrumAnalyserStreamer(
        grpc::ServerWriter<audio::proto::v1::audio::SpectrumAnalyserResponse> *writer)
        : writer_(writer)
    {
    }

    void GrpcSpectrumAnalyserStreamer::streamAudio(float *buffer)
    {
        if (writer_ == nullptr || buffer == nullptr)
        {
            return;
        }
        audio::proto::v1::audio::SpectrumAnalyserResponse r;
        r.mutable_data()->Reserve(SpectrumAnalyserSlicer::scopeSize);
        for (int i = 0; i < SpectrumAnalyserSlicer::scopeSize; ++i)
        {
            r.add_data(buffer[i]);
        }
        writer_->Write(r);
    }
} // namespace ducks::native
