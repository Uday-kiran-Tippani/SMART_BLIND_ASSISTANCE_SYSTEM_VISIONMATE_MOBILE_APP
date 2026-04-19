import os
import sys
import subprocess

def main():
    print("Installing ultralytics...")
    subprocess.check_call([sys.executable, "-m", "pip", "install", "ultralytics"])
    
    print("Exporting yolov8n to ncnn...")
    from ultralytics import YOLO
    model = YOLO("yolov8n.pt")
    model.export(format="ncnn")
    
if __name__ == "__main__":
    main()
