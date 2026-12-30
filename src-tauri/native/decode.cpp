// Windows Media Foundation fallback. Streams 16-bit PCM into a temporary WAV;
// no full decoded recording is held in memory. Compiled with the Windows SDK.
#define NOMINMAX
#include <windows.h>
#include <mfapi.h>
#include <mfidl.h>
#include <mfreadwrite.h>
#include <mferror.h>
#include <wrl/client.h>
#include <cstdint>
#include <algorithm>
#include <fstream>
#include <filesystem>
#include <thread>
using Microsoft::WRL::ComPtr;

struct ComSession {
    HRESULT hr = CoInitializeEx(nullptr, COINIT_MULTITHREADED);
    ~ComSession() { if (SUCCEEDED(hr)) CoUninitialize(); }
};
struct MfSession {
    HRESULT hr = MFStartup(MF_VERSION, MFSTARTUP_FULL);
    ~MfSession() { if (SUCCEEDED(hr)) MFShutdown(); }
};
static void u16(std::ostream& f, uint16_t x) { f.write(reinterpret_cast<const char*>(&x),2); }
static void u32(std::ostream& f, uint32_t x) { f.write(reinterpret_cast<const char*>(&x),4); }
static void header(std::ostream& f, uint32_t bytes, uint32_t rate, uint16_t channels) {
    f.write("RIFF",4); u32(f,36+bytes); f.write("WAVEfmt ",8); u32(f,16);
    u16(f,1); u16(f,channels); u32(f,rate); u32(f,rate*channels*2);
    u16(f,channels*2); u16(f,16); f.write("data",4); u32(f,bytes);
}
#define CHECK_HR(expr) do { HRESULT x=(expr); if (FAILED(x)) return x; } while(0)
static HRESULT decode(const wchar_t* input, const wchar_t* output) {
    ComSession com; if (FAILED(com.hr)) return com.hr;
    MfSession mf; if (FAILED(mf.hr)) return mf.hr;
    ComPtr<IMFSourceReader> reader;
    CHECK_HR(MFCreateSourceReaderFromURL(input,nullptr,reader.GetAddressOf()));
    CHECK_HR(reader->SetStreamSelection(MF_SOURCE_READER_ALL_STREAMS,FALSE));
    CHECK_HR(reader->SetStreamSelection(MF_SOURCE_READER_FIRST_AUDIO_STREAM,TRUE));
    ComPtr<IMFMediaType> pcm, actual;
    CHECK_HR(MFCreateMediaType(pcm.GetAddressOf()));
    CHECK_HR(pcm->SetGUID(MF_MT_MAJOR_TYPE,MFMediaType_Audio));
    CHECK_HR(pcm->SetGUID(MF_MT_SUBTYPE,MFAudioFormat_PCM));
    CHECK_HR(pcm->SetUINT32(MF_MT_AUDIO_BITS_PER_SAMPLE,16));
    CHECK_HR(reader->SetCurrentMediaType(MF_SOURCE_READER_FIRST_AUDIO_STREAM,nullptr,pcm.Get()));
    CHECK_HR(reader->GetCurrentMediaType(MF_SOURCE_READER_FIRST_AUDIO_STREAM,actual.GetAddressOf()));
    UINT32 rate=0, channels=0, bits=0;
    CHECK_HR(actual->GetUINT32(MF_MT_AUDIO_SAMPLES_PER_SECOND,&rate));
    CHECK_HR(actual->GetUINT32(MF_MT_AUDIO_NUM_CHANNELS,&channels));
    CHECK_HR(actual->GetUINT32(MF_MT_AUDIO_BITS_PER_SAMPLE,&bits));
    if (bits!=16 || !rate || rate>192000 || !channels || channels>8) return MF_E_INVALIDMEDIATYPE;
    std::ofstream file(std::filesystem::path(output),std::ios::binary|std::ios::trunc);
    if (!file) return E_FAIL;
    header(file,0,rate,static_cast<uint16_t>(channels));
    uint64_t total=0;
    const uint64_t limit=(std::min)(uint64_t(1800)*rate*channels*2,uint64_t(320)*1024*1024);
    for (;;) {
        DWORD flags=0; ComPtr<IMFSample> sample;
        CHECK_HR(reader->ReadSample(MF_SOURCE_READER_FIRST_AUDIO_STREAM,0,nullptr,&flags,nullptr,sample.GetAddressOf()));
        if (flags & (MF_SOURCE_READERF_ERROR | MF_SOURCE_READERF_CURRENTMEDIATYPECHANGED)) return E_FAIL;
        if (sample) {
            ComPtr<IMFMediaBuffer> buffer;
            CHECK_HR(sample->ConvertToContiguousBuffer(buffer.GetAddressOf()));
            BYTE* data=nullptr; DWORD length=0;
            CHECK_HR(buffer->Lock(&data,nullptr,&length));
            if (total+length>limit) { buffer->Unlock(); return E_FAIL; }
            file.write(reinterpret_cast<const char*>(data),length);
            HRESULT unlock=buffer->Unlock(); if (FAILED(unlock)) return unlock;
            if (!file) return E_FAIL;
            total+=length;
        }
        if (flags & MF_SOURCE_READERF_ENDOFSTREAM) break;
    }
    if (!total || total%(channels*2)) return E_FAIL;
    file.seekp(0); header(file,static_cast<uint32_t>(total),rate,static_cast<uint16_t>(channels));
    file.flush(); return file ? S_OK : E_FAIL;
}
// Effects: decode on a fresh MTA thread, isolated from the audio player's COM
// apartment. Join before returning so the UTF-16 paths remain valid and all
// Media Foundation objects, COM state and file handles have been released.
// No decoder thread is retained during idle/background operation.
extern "C" int32_t athan_decode_pcm(const wchar_t* input,const wchar_t* output) noexcept {
    try {
        HRESULT result = E_FAIL;
        std::thread decoder([&result, input, output]() noexcept {
            try {
                result = decode(input, output);
            } catch (...) {
                result = E_FAIL;
            }
        });
        decoder.join();
        return static_cast<int32_t>(result);
    } catch (...) {
        return static_cast<int32_t>(E_FAIL);
    }
}
