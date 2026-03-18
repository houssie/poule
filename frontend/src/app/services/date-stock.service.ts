import { Injectable } from '@angular/core';
import { BehaviorSubject, Observable } from 'rxjs';

@Injectable({ providedIn: 'root' })
export class DateStockService {
  private dateSubject = new BehaviorSubject<string>(this.getTodayDate());
  
  dateConsultation$: Observable<string> = this.dateSubject.asObservable();

  private getTodayDate(): string {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
  }

  setDate(date: string): void {
    this.dateSubject.next(date);
  }

  getDate(): string {
    return this.dateSubject.value;
  }

  getDateAsDate(): Date {
    return new Date(this.getDate() + 'T00:00:00');
  }
}
