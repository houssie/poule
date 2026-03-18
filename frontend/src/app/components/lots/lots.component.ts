import { Component, OnInit } from '@angular/core';
import { CommonModule, DatePipe, DecimalPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../../services/api.service';
import { MessageService } from '../../services/message.service';
import { Lot, Race } from '../../models/models';

@Component({
  selector: 'app-lots',
  standalone: true,
  imports: [CommonModule, FormsModule],
  providers: [DatePipe],
  templateUrl: './lots.component.html'
})
export class LotsComponent implements OnInit {
  lotsList: Lot[] = [];
  races: Race[] = [];
  showForm = false;
  form: any = { 
    date_entree: this.getTodayDate(),
    age_entree_semaine: 0,
    poids_initial: 50,
    nombre_males: 0,
    nombre_femelles: 0,
    sexe: '',
    source: 'direct'
  };
  editing: number | null = null;
  editForm: any = {};

  constructor(private api: ApiService, public msg: MessageService, private datePipe: DatePipe) {}

  getTodayDate(): string {
    const today = new Date();
    return today.toISOString().split('T')[0];
  }

  ngOnInit(): void {
    this.loadRaces();
    this.load();
  }

  loadRaces(): void {
    this.api.getRaces().subscribe(data => this.races = data);
  }

  load(): void {
    this.api.getLots().subscribe(data => this.lotsList = data);
  }

  formatDate(date: string): string {
    return date.split('T')[0];
  }

  add(): void {
    const data = { ...this.form };
    this.api.addLot(data).subscribe({
      next: () => {
        this.msg.show('Lot ajouté avec succès');
        this.form = { 
          date_entree: this.getTodayDate(),
          age_entree_semaine: 0,
          poids_initial: 50,
          nombre_males: 0,
          nombre_femelles: 0,
          sexe: '',
          source: 'direct'
        };
        this.showForm = false;
        this.load();
      },
      error: (err) => this.msg.show(err.error?.error || "Erreur lors de l'ajout", 'error')
    });
  }

  edit(lot: Lot): void {
    this.editing = lot.id;
    this.editForm = {
      nom: lot.nom,
      date_entree: lot.date_entree.split('T')[0],
      nombre: lot.nombre,
      race_id: lot.race_id,
      age_entree_semaine: lot.age_entree_semaine,
      poids_initial: lot.poids_initial ?? 50,
      nombre_males: lot.nombre_males ?? 0,
      nombre_femelles: lot.nombre_femelles ?? 0,
      sexe: lot.sexe || '',
      source: lot.source || 'direct'
    };
  }

  cancelEdit(): void {
    this.editing = null;
    this.editForm = {};
  }

  saveEdit(id: number): void {
    const data = { ...this.editForm };
    this.api.updateLot(id, data).subscribe({
      next: () => {
        this.msg.show('Lot modifié avec succès');
        this.editing = null;
        this.load();
      },
      error: (err) => this.msg.show(err.error?.error || 'Erreur lors de la modification', 'error')
    });
  }

  remove(id: number): void {
    if (confirm('Supprimer ce lot et ses mortalités associées ?')) {
      this.api.deleteLot(id).subscribe(() => {
        this.msg.show('Lot supprimé');
        this.load();
      });
    }
  }

  getTotalPoulets(): number {
    return this.lotsList.reduce((sum, l) => sum + (l.nombre || 0), 0);
  }

  getTotalMales(): number {
    return this.lotsList.reduce((sum, l) => sum + (l.nombre_males || 0), 0);
  }

  getTotalFemelles(): number {
    return this.lotsList.reduce((sum, l) => sum + (l.nombre_femelles || 0), 0);
  }

  getMalePercent(lot: any): number {
    const total = (lot.nombre_males || 0) + (lot.nombre_femelles || 0);
    if (total === 0) return 0;
    return (lot.nombre_males || 0) / total * 100;
  }
}
