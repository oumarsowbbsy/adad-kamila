import {Pipe, PipeTransform, inject} from '@angular/core';
import {LanguageService} from '../services/language.service';

@Pipe({name: 'translate', standalone: true, pure: false})
export class TranslatePipe implements PipeTransform {
  private readonly language = inject(LanguageService);
  transform(key: string | null | undefined, parameters: readonly unknown[] = []): string { return this.language.t(key ?? '', parameters); }
}

@Pipe({name: 'translateError', standalone: true, pure: false})
export class TranslateErrorPipe implements PipeTransform {
  private readonly language = inject(LanguageService);
  transform(message: string | null | undefined): string { return this.language.error(message ?? ''); }
}

@Pipe({name: 'localizedDate', standalone: true, pure: false})
export class LocalizedDatePipe implements PipeTransform {
  private readonly language = inject(LanguageService);
  transform(value: string | null | undefined): string { return this.language.date(value); }
}
