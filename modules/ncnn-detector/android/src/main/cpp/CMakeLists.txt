cmake_minimum_required(VERSION 3.4.1)
project("ncnn_detector")

# Path to the static libraries
set(ncnn_lib_dir ${CMAKE_SOURCE_DIR}/../libs/${ANDROID_ABI}/lib)

# Collect all static libraries in that directory (including ncnn and its dependencies)
file(GLOB NCNN_DEPS_LIBS "${ncnn_lib_dir}/*.a")

# Import ncnn (though we'll link all .a files together)
add_library(ncnn STATIC IMPORTED)
set_target_properties(ncnn PROPERTIES IMPORTED_LOCATION ${ncnn_lib_dir}/libncnn.a)

# Include headers (now points to the parent 'include' folder)
include_directories(${CMAKE_SOURCE_DIR}/../libs/${ANDROID_ABI}/include)

# Your JNI library
add_library(ncnn_detector SHARED ncnn_detector_jni.cpp)

# Find required system libraries
find_library(log-lib log)
find_library(android-lib android)
find_library(z-lib z)
find_library(jnigraphics-lib jnigraphics)

# Enable OpenMP
find_package(OpenMP REQUIRED)

# Link everything
target_link_libraries(ncnn_detector
    ${NCNN_DEPS_LIBS}          # all static libs (ncnn, glslang, SPIRV, etc.)
    ${OpenMP_CXX_LIBRARIES}    # OpenMP runtime
    ${log-lib}
    ${android-lib}
    ${z-lib}
    ${jnigraphics-lib}
)

# Add OpenMP compile flags
target_compile_options(ncnn_detector PRIVATE ${OpenMP_CXX_FLAGS})