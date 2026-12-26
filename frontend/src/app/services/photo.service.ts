import { Injectable } from '@angular/core';

const LONGEST_SIDE = 1280;

@Injectable({ providedIn: 'root' })
export class PhotoService {
    /** Redraws a photo as a small JPEG in base64. This also drops the place and time stored in it. */
    async shrink(file: File, longestSide = LONGEST_SIDE): Promise<string> {
        const picture = await createImageBitmap(file);
        const scale = Math.min(1, longestSide / Math.max(picture.width, picture.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(picture.width * scale);
        canvas.height = Math.round(picture.height * scale);
        const context = canvas.getContext('2d')!;
        // JPEG has no transparency; without this it turns black.
        context.fillStyle = 'white';
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.drawImage(picture, 0, 0, canvas.width, canvas.height);
        picture.close();
        return canvas.toDataURL('image/jpeg', 0.8).split(',')[1];
    }
}
