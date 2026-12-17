import {Injectable, inject} from '@angular/core';
import {HttpClient} from '@angular/common/http';
import {AbjadSystem} from '../models/calculation.models';

export type Language = 'fr' | 'en' | 'ar';
export interface AccountPreferences { language: Language; defaultSystem: AbjadSystem; revision: number; deletionAvailable: boolean; }
export type DeletionState = 'NONE' | 'PENDING' | 'COMPLETED';
@Injectable({providedIn: 'root'})
export class AccountApi {
  private readonly http = inject(HttpClient);
  get() { return this.http.get<AccountPreferences>('/api/v1/account'); }
  update(language: Language, defaultSystem: AbjadSystem, revision: number) { return this.http.put<AccountPreferences>('/api/v1/account', {language, defaultSystem, revision}); }
  deleteAccount() { return this.http.delete<{status: DeletionState}>('/api/v1/account', {body: {confirmation: 'SUPPRIMER'}}); }
  deletion() { return this.http.get<{status: DeletionState}>('/api/v1/account/deletion'); }
}
