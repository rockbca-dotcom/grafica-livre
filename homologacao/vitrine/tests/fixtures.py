from PIL import Image

Image.new("RGB", (1600, 1600), (245,210,22)).save("/tmp/amei-square.webp", format="WEBP", quality=78)
Image.new("RGB", (500, 500), (90,90,12)).save("/tmp/amei-wrong.webp", format="WEBP", quality=78)
Image.new("RGB", (960, 560), (230,50,30)).save("/tmp/vit-red.png")
