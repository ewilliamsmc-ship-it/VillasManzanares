import { afterNextRender, Component, ElementRef, OnDestroy, output, viewChild } from '@angular/core';
import { BrowserQRCodeReader, IScannerControls } from '@zxing/browser';

@Component({
  selector: 'app-camera',
  template: `<video #video class="aspect-square w-full rounded-xl bg-black object-cover" muted playsinline></video>`,
})
export class Camera implements OnDestroy {
  readonly scanned = output<string>();
  readonly failed = output<void>();
  private readonly video = viewChild.required<ElementRef<HTMLVideoElement>>('video');
  private controls?: IScannerControls;
  private done = false;

  constructor() {
    afterNextRender(() => void this.start());
  }

  private async start(): Promise<void> {
    try {
      const controls = await new BrowserQRCodeReader().decodeFromConstraints(
        { video: { facingMode: 'environment' } },
        this.video().nativeElement,
        (result) => {
          if (!result || this.done) return;
          this.done = true;
          this.scanned.emit(result.getText());
        },
      );
      // El componente pudo cerrarse mientras se pedía permiso.
      if (this.done) controls.stop();
      else this.controls = controls;
    } catch {
      this.failed.emit();
    }
  }

  ngOnDestroy(): void {
    this.done = true;
    this.controls?.stop();
  }
}
