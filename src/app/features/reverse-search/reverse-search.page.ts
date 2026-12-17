import {inject as languageInject} from '@angular/core';
import {LanguageService} from './../../core/services/language.service';
import {TranslatePipe} from './../../core/i18n/translation-pipes';
import { Component } from '@angular/core';
import { IonBackButton, IonButtons, IonContent, IonHeader, IonTitle, IonToolbar } from '@ionic/angular';
import { ReverseSearchComponent } from './reverse-search.component';
import {NotificationBellComponent} from '../notifications/notification-bell.component';

@Component({
  standalone: true,
  selector: 'app-reverse-search-page',
  templateUrl: './reverse-search.page.html',
  imports: [NotificationBellComponent, TranslatePipe, IonBackButton, IonButtons, IonContent, IonHeader, IonTitle, IonToolbar, ReverseSearchComponent]
})
export class ReverseSearchPage {
  readonly i18n = languageInject(LanguageService);}
