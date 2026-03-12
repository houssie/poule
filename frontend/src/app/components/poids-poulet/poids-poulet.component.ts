import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../../services/api.service';
import { MessageService } from '../../services/message.service';
import { PoidsPouletResult, Race } from '../../models/models';

@Component({
  selector: 'app-poids-poulet',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './poids-poulet.component.html'
})
export class PoidsPouletComponent implements OnInit {
  races: Race[] = [];
  result: PoidsPouletResult | null = null;

  form = {
    race_id: null as number | null,
    date_debut: '',
    date_fin: ''
  };

  constructor(private api: ApiService, public msg: MessageService) {}

  ngOnInit(): void {
    this.initializeDates();
    this.loadRaces();
  }

  initializeDates(): void {
    const today = new Date();
    const debut = new Date(today);
    debut.setDate(today.getDate() - 28);

    this.form.date_debut = debut.toISOString().slice(0, 10);
    this.form.date_fin = today.toISOString().slice(0, 10);
  }

  loadRaces(): void {
    this.api.getRaces().subscribe({
      next: (data) => {
        this.races = data;
        if (!this.form.race_id && this.races.length > 0) {
          this.form.race_id = this.races[0].id;
        }
      },
      error: (err) => this.msg.show(err.error?.error || 'Erreur chargement des races', 'error')
    });
  }

  calculer(): void {
    if (!this.form.race_id || !this.form.date_debut || !this.form.date_fin) {
      this.msg.show('Veuillez remplir race, date début et date fin', 'error');
      return;
    }

    this.api.getPoidsPoulet(this.form.race_id, this.form.date_debut, this.form.date_fin).subscribe({
      next: (data) => {
        this.result = data;
        this.msg.show('Poids exact calculé avec succès');
      },
      error: (err) => {
        this.result = null;
        this.msg.show(err.error?.error || 'Erreur lors du calcul du poids', 'error');
      }
    });
  }
}
