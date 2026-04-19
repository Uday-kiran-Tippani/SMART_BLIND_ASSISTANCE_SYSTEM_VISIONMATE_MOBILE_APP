package expo.modules.ncnndetector

import android.annotation.SuppressLint
import android.content.Context
import android.util.Log
import android.view.ViewGroup
import androidx.camera.core.CameraSelector
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.Preview
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.core.content.ContextCompat
import androidx.lifecycle.LifecycleOwner
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.viewevent.EventDispatcher
import expo.modules.kotlin.views.ExpoView
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors

@SuppressLint("ViewConstructor")
class NcnnCameraView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {

    private var previewView: PreviewView = PreviewView(context).apply {
        layoutParams = ViewGroup.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.MATCH_PARENT
        )
        scaleType = PreviewView.ScaleType.FILL_CENTER
    }
    
    // Dedicated asynchronous GPU pushing thread
    private val cameraExecutor: ExecutorService = Executors.newSingleThreadExecutor()
    private val onDetections by EventDispatcher()

    init {
        addView(previewView)
        startCamera()
    }

    private fun startCamera() {
        val cameraProviderFuture = ProcessCameraProvider.getInstance(context)
        cameraProviderFuture.addListener({
            val cameraProvider: ProcessCameraProvider = cameraProviderFuture.get()
            
            // 1. Build the Preview UI layer
            val preview = Preview.Builder().build().also {
                it.setSurfaceProvider(previewView.surfaceProvider)
            }

            // 2. Build the Raw Video Feed pipeline natively into NCNN C++
            val imageAnalyzer = ImageAnalysis.Builder()
                // DROP frames instantly if NCNN is currently busy
                .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
                .setOutputImageFormat(ImageAnalysis.OUTPUT_IMAGE_FORMAT_RGBA_8888)
                .build()
                .also {
                    it.setAnalyzer(cameraExecutor) { imageProxy ->
                        try {
                            val bitmap = imageProxy.toBitmap()
                            
                            // Bypass Base64 encoding. Send physically to memory.
                            val detections = NcnnDetectorModule.instance?.sharedDetect(bitmap)
                            
                            if (detections != null) {
                                val detectionMaps = detections.map { d ->
                                    mapOf(
                                        "classId" to d.classId,
                                        "label" to d.label,
                                        "confidence" to d.confidence,
                                        "x" to d.x,
                                        "y" to d.y,
                                        "width" to d.width,
                                        "height" to d.height
                                    )
                                }
                                // Emit ONLY json boundaries up to React Native
                                onDetections(mapOf("results" to detectionMaps))
                            }
                        } catch (e: Exception) {
                            Log.e("NcnnCameraView", "Frame processing failed", e)
                        } finally {
                            // Erase raw physical frame to prevent memory leak
                            imageProxy.close()
                        }
                    }
                }

            val cameraSelector = CameraSelector.DEFAULT_BACK_CAMERA
            try {
                cameraProvider.unbindAll()
                
                // Securely attach to Android Lifecycle
                val lifecycleOwner = appContext.currentActivity as? LifecycleOwner
                if (lifecycleOwner != null) {
                    cameraProvider.bindToLifecycle(
                        lifecycleOwner,
                        cameraSelector,
                        preview,
                        imageAnalyzer
                    )
                } else {
                    Log.e("NcnnCameraView", "Context is not an AndroidX LifecycleOwner!")
                }
            } catch (exc: Exception) {
                Log.e("NcnnCameraView", "Camera binding explicitly failed", exc)
            }
        }, ContextCompat.getMainExecutor(context))
    }
}
