#include <jni.h>
#include <android/asset_manager.h>
#include <android/asset_manager_jni.h>
#include <android/log.h>
#include <android/bitmap.h>
#include <string>
#include <vector>
#include <ncnn/net.h>
#include <ncnn/mat.h>

#define LOG_TAG "NcnnDetector"
#define LOGD(...) __android_log_print(ANDROID_LOG_DEBUG, LOG_TAG, __VA_ARGS__)

static ncnn::Net* g_net_custom = nullptr;
static ncnn::Net* g_net_coco = nullptr;
static AAssetManager* g_assetManager = nullptr;

// Helper to read a file from assets into a byte vector
static bool readAssetFile(const char* path, std::vector<char>& buffer) {
    if (!g_assetManager) return false;
    AAsset* asset = AAssetManager_open(g_assetManager, path, AASSET_MODE_BUFFER);
    if (!asset) return false;
    size_t size = AAsset_getLength(asset);
    buffer.resize(size);
    memcpy(buffer.data(), AAsset_getBuffer(asset), size);
    AAsset_close(asset);
    return true;
}

extern "C" {

JNIEXPORT jboolean JNICALL
Java_expo_modules_ncnndetector_NcnnDetectorModule_nativeLoadModel(JNIEnv* env, jobject thiz, jobject assetManager) {
    LOGD("nativeLoadModel called");

    // Store asset manager for later use
    g_assetManager = AAssetManager_fromJava(env, assetManager);
    if (!g_assetManager) {
        LOGD("Failed to get asset manager");
        return JNI_FALSE;
    }

    if (g_net_custom) {
        delete g_net_custom;
        g_net_custom = nullptr;
    }
    if (g_net_coco) {
        delete g_net_coco;
        g_net_coco = nullptr;
    }

    // --- Load Custom Model ---
    g_net_custom = new ncnn::Net();
    g_net_custom->opt.use_vulkan_compute = false;
    
    if (g_net_custom->load_param(g_assetManager, "yolov8n-int8.param") != 0 || 
        g_net_custom->load_model(g_assetManager, "yolov8n-int8.bin") != 0) {
        LOGD("Failed to load custom model from AAssetManager");
        delete g_net_custom;
        g_net_custom = nullptr;
    } else {
        LOGD("Successfully loaded custom model from AAssetManager");
    }

    // --- Load COCO Model ---
    g_net_coco = new ncnn::Net();
    g_net_coco->opt.use_vulkan_compute = false;
    
    if (g_net_coco->load_param(g_assetManager, "yolov8n_ncnn_model/model.ncnn.param") != 0 || 
        g_net_coco->load_model(g_assetManager, "yolov8n_ncnn_model/model.ncnn.bin") != 0) {
        LOGD("Failed to load COCO model from AAssetManager");
        delete g_net_coco;
        g_net_coco = nullptr;
    } else {
        LOGD("Successfully loaded COCO model from AAssetManager");
    }

    if (!g_net_custom && !g_net_coco) {
        return JNI_FALSE;
    }
    return JNI_TRUE;
}

JNIEXPORT jfloatArray JNICALL
Java_expo_modules_ncnndetector_NcnnDetectorModule_nativeDetectFromBitmap(JNIEnv* env, jobject thiz, jobject bitmap) {
    LOGD("nativeDetectFromBitmap called");

    if (!g_net_custom && !g_net_coco) {
        LOGD("No Models loaded");
        return nullptr;
    }

    // Convert bitmap to ncnn::Mat
    ncnn::Mat in = ncnn::Mat::from_android_bitmap_resize(env, bitmap, ncnn::Mat::PIXEL_RGB, 640, 640);
    const float norm_vals[3] = {1 / 255.f, 1 / 255.f, 1 / 255.f};
    in.substract_mean_normalize(0, norm_vals);

    std::vector<float> all_detections;

    // ----- RUN CUSTOM MODEL -----
    if (g_net_custom) {
        ncnn::Extractor ex1 = g_net_custom->create_extractor();
        std::vector<const char*> in_names = g_net_custom->input_names();
        std::vector<const char*> out_names = g_net_custom->output_names();
        if (in_names.empty()) in_names.push_back("images");
        if (out_names.empty()) out_names.push_back("output0");
        
        ex1.input(in_names[0], in);
        ncnn::Mat out1;
        ex1.extract(out_names[0], out1);

        all_detections.push_back(out1.w);
        all_detections.push_back(out1.h);
        all_detections.push_back(out1.c);
        for (int q = 0; q < out1.c; q++) {
            const float* ptr = out1.channel(q);
            for (int y = 0; y < out1.h; y++) {
                for (int x = 0; x < out1.w; x++) {
                    all_detections.push_back(ptr[x]);
                }
                ptr += out1.w;
            }
        }
    } else {
        all_detections.push_back(0); // w
        all_detections.push_back(0); // h
        all_detections.push_back(0); // c
    }

    // ----- RUN COCO MODEL -----
    if (g_net_coco) {
        ncnn::Extractor ex2 = g_net_coco->create_extractor();
        std::vector<const char*> in_names = g_net_coco->input_names();
        std::vector<const char*> out_names = g_net_coco->output_names();
        if (in_names.empty()) in_names.push_back("images");
        if (out_names.empty()) out_names.push_back("output0");
        
        ex2.input(in_names[0], in);
        ncnn::Mat out2;
        ex2.extract(out_names[0], out2);

        all_detections.push_back(out2.w);
        all_detections.push_back(out2.h);
        all_detections.push_back(out2.c);
        for (int q = 0; q < out2.c; q++) {
            const float* ptr = out2.channel(q);
            for (int y = 0; y < out2.h; y++) {
                for (int x = 0; x < out2.w; x++) {
                    all_detections.push_back(ptr[x]);
                }
                ptr += out2.w;
            }
        }
    } else {
        all_detections.push_back(0); // w
        all_detections.push_back(0); // h
        all_detections.push_back(0); // c
    }

    jfloatArray result = env->NewFloatArray(all_detections.size());
    if (result != nullptr) {
        env->SetFloatArrayRegion(result, 0, all_detections.size(), all_detections.data());
    }
    return result;
}

} // extern "C"






