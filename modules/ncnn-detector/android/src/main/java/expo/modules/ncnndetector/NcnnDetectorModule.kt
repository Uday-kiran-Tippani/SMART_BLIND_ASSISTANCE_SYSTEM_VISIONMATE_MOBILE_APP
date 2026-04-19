package expo.modules.ncnndetector

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.util.Base64
import android.util.Log
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.ByteArrayOutputStream
import java.io.InputStream

class NcnnDetectorModule : Module() {
    private var modelLoaded = false

    // Load the native library
    init {
        System.loadLibrary("ncnn_detector")
        Log.d("NcnnDetector", "Native library loaded, module initialized")
    }

    // Native method declarations
    // Native method declarations
    external fun nativeLoadModel(assetManager: Any?): Boolean
    external fun nativeDetectFromBitmap(bitmap: Bitmap): FloatArray?

    companion object {
        var instance: NcnnDetectorModule? = null
    }

    override fun definition() = ModuleDefinition {
        Name("NcnnDetector")

        // Expose our new CameraX UI wrapper to React Native
        View(NcnnCameraView::class) {
            Events("onDetections")
        }

        Function("loadModel") {
            if (modelLoaded) return@Function true
            val context = appContext.reactContext ?: return@Function false
            val assetManager = context.assets
            
            // Set static instance reference for CameraX fast access
            instance = this@NcnnDetectorModule

            Log.d("NcnnDetector", "loadModel called, assetManager = $assetManager")
            val success = nativeLoadModel(assetManager)
            if (success) {
                modelLoaded = true
                Log.d("NcnnDetector", "Model loaded successfully")
            } else {
                Log.e("NcnnDetector", "nativeLoadModel returned false")
            }
            success
        }

        Function("detectFromBase64") { base64Image: String ->
            if (!modelLoaded) {
                Log.e("NcnnDetector", "detectFromBase64 called but model not loaded")
                return@Function emptyList<Map<String, Any>>()
            }

            try {
                // Decode base64 to Bitmap
                val bytes = Base64.decode(base64Image, Base64.DEFAULT)
                val bitmap = BitmapFactory.decodeByteArray(bytes, 0, bytes.size)

                val outputs = nativeDetectFromBitmap(bitmap) ?: return@Function emptyList()
                val detections = postprocess(outputs)
                detections.map { detection ->
                    mapOf(
                        "classId" to detection.classId,
                        "label" to detection.label,
                        "confidence" to detection.confidence,
                        "x" to detection.x,
                        "y" to detection.y,
                        "width" to detection.width,
                        "height" to detection.height
                    )
                }
            } catch (e: Exception) {
                e.printStackTrace()
                emptyList()
            }
        }
        }
    }

    // Public method that CameraX will access continuously without Base64 encoding bridging
    fun sharedDetect(bitmap: Bitmap): List<Detection>? {
        if (!modelLoaded) return null
        val outputs = nativeDetectFromBitmap(bitmap) ?: return null
        return postprocess(outputs)
    }

    private fun parseSubGrid(outputs: FloatArray, startIndex: Int, classIdOffset: Int): Pair<List<Box>, Int> {
        if (startIndex + 2 >= outputs.size) return Pair(emptyList(), startIndex)
        val outW = outputs[startIndex].toInt()
        val outH = outputs[startIndex + 1].toInt()
        val outC = outputs[startIndex + 2].toInt()
        
        if (outW == 0 || outH == 0 || outC == 0) return Pair(emptyList(), startIndex + 3)

        var numPredictions = 0
        var numClasses = 0
        var isTransposed = false

        if (outC > 1 && outW > 1) {
            // PNNX native layout: c=84, h=1, w=8400
            numPredictions = outW
            numClasses = outC - 4
            isTransposed = false
        } else if (outW > outH) {
            numPredictions = outW
            numClasses = outH - 4
            isTransposed = false
        } else {
            numPredictions = outH
            numClasses = outW - 4
            isTransposed = true
        }

        val gridDataSize = outW * outH * outC
        if (startIndex + 3 + gridDataSize > outputs.size) {
            Log.e("NcnnDetector", "Subgrid parsing out of bounds. Expected grid size: $gridDataSize, Remaining array: ${outputs.size - (startIndex + 3)}")
            return Pair(emptyList(), outputs.size)
        }

        val outData = outputs.sliceArray(startIndex + 3 until startIndex + 3 + gridDataSize)
        val nextIndex = startIndex + 3 + gridDataSize

        val boxes = mutableListOf<Box>()
        for (i in 0 until numPredictions) {
            val cx = if (!isTransposed) outData[0 * numPredictions + i] else outData[i * outW + 0]
            val cy = if (!isTransposed) outData[1 * numPredictions + i] else outData[i * outW + 1]
            val w = if (!isTransposed) outData[2 * numPredictions + i] else outData[i * outW + 2]
            val h = if (!isTransposed) outData[3 * numPredictions + i] else outData[i * outW + 3]

            var maxProb = -1f
            var classId = -1

            for (c in 0 until numClasses) {
                val prob = if (!isTransposed) outData[(4 + c) * numPredictions + i] else outData[i * outW + 4 + c]
                if (prob > maxProb) {
                    maxProb = prob
                    classId = c
                }
            }

            // Restored threshold to 50% so Javascript can handle sophisticated filtering without blinding the camera
            if (maxProb >= 0.5f) {
                val finalCx = (cx / 640f).coerceIn(0f, 1f)
                val finalCy = (cy / 640f).coerceIn(0f, 1f)
                val finalW = (w / 640f).coerceIn(0f, 1f)
                val finalH = (h / 640f).coerceIn(0f, 1f)
                boxes.add(Box(finalCx, finalCy, finalW, finalH, classId + classIdOffset, maxProb))
            }
        }
        return Pair(boxes, nextIndex)
    }

    private fun postprocess(outputs: FloatArray): List<Detection> {
        val (boxes1, nextIndex) = parseSubGrid(outputs, 0, 0)         // Custom road obstacles model
        val (boxes2, _) = parseSubGrid(outputs, nextIndex, 100)       // Standard COCO model (Offset +100)
        
        val allBoxes = boxes1 + boxes2
        val nmsThreshold = 0.45f
        val selected = nms(allBoxes.toMutableList(), nmsThreshold)

        return selected.map { box ->
            Detection(
                classId = box.classId,
                label = getLabel(box.classId),
                confidence = box.confidence,
                x = box.x,
                y = box.y,
                width = box.w,
                height = box.h
            )
        }
    }

    private fun sigmoid(x: Float): Float = 1.0f / (1.0f + Math.exp(-x.toDouble()).toFloat())

    private fun nms(boxes: List<Box>, threshold: Float): List<Box> {
        val sorted = boxes.sortedByDescending { it.confidence }
        val selected = mutableListOf<Box>()
        for (box in sorted) {
            var keep = true
            for (sel in selected) {
                if (box.classId != sel.classId) continue
                if (computeIou(box, sel) > threshold) {
                    keep = false
                    break
                }
            }
            if (keep) selected.add(box)
        }
        return selected
    }

    private fun computeIou(a: Box, b: Box): Float {
        val x1 = maxOf(a.x, b.x)
        val y1 = maxOf(a.y, b.y)
        val x2 = minOf(a.right, b.right)
        val y2 = minOf(a.bottom, b.bottom)
        val intersection = maxOf(0f, x2 - x1) * maxOf(0f, y2 - y1)
        val areaA = a.w * a.h
        val areaB = b.w * b.h
        val union = areaA + areaB - intersection
        return if (union > 0) intersection / union else 0f
    }

    private fun getLabel(classId: Int): String {
        return if (classId < 100) {
            when (classId) {
                0 -> "speed-breaker"
                1 -> "pothole"
                2 -> "unpaved-road"
                else -> "custom_$classId"
            }
        } else {
            "coco_${classId - 100}"
        }
    }

    data class Box(
        val cx: Float, val cy: Float, val w: Float, val h: Float,
        val classId: Int, val confidence: Float
    ) {
        val x: Float get() = cx - w/2
        val y: Float get() = cy - h/2
        val right: Float get() = x + w
        val bottom: Float get() = y + h
    }

    data class Detection(
        val classId: Int, val label: String, val confidence: Float,
        val x: Float, val y: Float, val width: Float, val height: Float
    )
}