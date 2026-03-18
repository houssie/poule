import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../../services/api.service';
import { MessageService } from '../../services/message.service';
import { Race } from '../../models/models';

@Component({
  selector: 'app-race-config',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './race-config.component.html',
  styleUrl: './race-config.component.css'
})
export class RaceConfigComponent implements OnInit {
  races: Race[] = [];
  selectedRace: Race | null = null;
  editForm = {
    taux_perte_oeufs: 30,
    ratio_male_femelle: 50,
    capacite_ponte: 250
  };
  isEditing = false;
  Math = Math;

  constructor(private api: ApiService, public msg: MessageService) {}

  ngOnInit(): void {
    this.loadRaces();
  }

  loadRaces(): void {
    this.api.getRaces().subscribe({
      next: (data) => this.races = data,
      error: (err) => this.msg.show('Erreur chargement races', 'error')
    });
  }

  selectRace(race: Race): void {
    this.selectedRace = race;
    this.editForm = {
      taux_perte_oeufs: race.taux_perte_oeufs ?? 30,
      ratio_male_femelle: race.ratio_male_femelle ?? 50,
      capacite_ponte: race.capacite_ponte ?? 250
    };
    this.isEditing = false;
  }

  toggleEdit(): void {
    this.isEditing = !this.isEditing;
  }

  saveChanges(): void {
    if (!this.selectedRace) return;

    this.api.updateRace(this.selectedRace.id, this.editForm).subscribe({
      next: (updated) => {
        // Mettre à jour la course dans la liste
        const index = this.races.findIndex(r => r.id === updated.id);
        if (index !== -1) {
          this.races[index] = updated;
        }
        this.selectedRace = updated;
        this.isEditing = false;
        this.msg.show('Configuration mise à jour', 'success');
      },
      error: (err) => this.msg.show('Erreur mise à jour', 'error')
    });
  }

  cancelEdit(): void {
    this.isEditing = false;
    if (this.selectedRace) {
      this.editForm = {
        taux_perte_oeufs: this.selectedRace.taux_perte_oeufs ?? 30,
        ratio_male_femelle: this.selectedRace.ratio_male_femelle ?? 50,
        capacite_ponte: this.selectedRace.capacite_ponte ?? 250
      };
    }
  }
}
