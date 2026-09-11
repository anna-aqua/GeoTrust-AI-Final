import cv2

before = cv2.imread("data/before.png")
after = cv2.imread("data/after.png")
label = cv2.imread("data/label.png", cv2.IMREAD_GRAYSCALE)

if before is None or after is None or label is None:
    print("Error loading images.")
    exit()

# Convert before and after images to grayscale
before_gray = cv2.cvtColor(before, cv2.COLOR_BGR2GRAY)
after_gray = cv2.cvtColor(after, cv2.COLOR_BGR2GRAY)

# Find absolute difference
difference = cv2.absdiff(before_gray, after_gray)

# Convert difference image into black/white mask
_, mask = cv2.threshold(difference, 30, 255, cv2.THRESH_BINARY)

# Save outputs
cv2.imwrite("results/difference.png", difference)
cv2.imwrite("results/basic_mask.png", mask)

print("Basic change detection completed.")
print("Saved: results/difference.png")
print("Saved: results/basic_mask.png")