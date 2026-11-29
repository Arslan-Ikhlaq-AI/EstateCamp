<?php

use App\Models\Property;
use App\Models\Room;
use App\Models\RoomType;
use App\Models\User;
use Database\Seeders\PortfolioSeeder;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Inertia\Testing\AssertableInertia as Assert;

/**
 * @return array<string, mixed>
 */
function validRoomInput(Property $property, array $overrides = []): array
{
    return [
        'property_id' => $property->id,
        'room_number' => '301',
        'block' => 'B',
        'floor_number' => 3,
        'capacity' => 4,
        'area_sqm' => 24,
        'monthly_rent' => 2600,
        'amenities' => ['air_conditioning', 'wifi'],
        'status' => 'active',
        ...$overrides,
    ];
}

test('guests are redirected to the login page', function () {
    $this->get(route('rooms.index'))->assertRedirect(route('login'));
});

test('users without a company see an empty list and cannot add rooms', function () {
    $user = User::factory()->create();

    $this->actingAs($user)
        ->get(route('rooms.index'))
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page->component('Rooms/Index')->where('company', null));

    $this->actingAs($user)->get(route('rooms.create'))->assertForbidden();
});

describe('for the seeded demo company', function () {
    beforeEach(function () {
        $this->seed(PortfolioSeeder::class);

        $this->superAdmin = User::where('email', 'omar.rahman@horizonfm.test')->sole();
        $this->alQuoz = Property::where('code', 'HFM-AQZ-01')->sole();
        letDemoRooms();
    });

    test('lists rooms with their property, occupancy and portfolio summary', function () {
        $this->actingAs($this->superAdmin)
            ->get(route('rooms.index'))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('Rooms/Index')
                ->where('rooms.total', 10)
                ->where('rooms.data.0.property.code', 'HFM-AQZ-01')
                ->where('rooms.data.0.number', '101')
                ->where('rooms.data.0.photoUrl', '/images/demo/room-dormitory.svg')
                ->where('summary.rooms', 10)
                ->where('summary.maintenance', 1)
                ->where('summary.roomOccupancy.occupancyRate', 44.4)
                ->where('summary.roomOccupancy.available', 5)
                ->where('summary.rentRoll', 11100)
            );
    });

    test('narrows the list by each filter', function (array $query, int $total) {
        $this->actingAs($this->superAdmin)
            ->get(route('rooms.index', $query))
            ->assertInertia(fn (Assert $page) => $page->where('rooms.total', $total));
    })->with([
        'property' => [['properties' => ['HFM-JBA-01']], 5],
        'status' => [['status' => ['under_maintenance']], 1],
        'vacant' => [['availability' => ['vacant']], 5],
        'occupied' => [['availability' => ['occupied']], 4],
        'search by room number' => [['search' => '20'], 4],
        'search by property name' => [['search' => 'jebel'], 5],
    ]);

    test('has no room type or gender filter', function () {
        $this->actingAs($this->superAdmin)
            ->get(route('rooms.index', ['types' => ['dormitory'], 'gender' => ['female']]))
            ->assertInertia(fn (Assert $page) => $page
                ->where('rooms.total', 10)
                ->missing('filters.types')
                ->missing('filters.gender')
                ->missing('facets.types')
                ->missing('facets.gender')
            );
    });

    test('counts each filter option against the other filters', function () {
        $this->actingAs($this->superAdmin)
            ->get(route('rooms.index', ['properties' => ['HFM-JBA-01']]))
            ->assertInertia(fn (Assert $page) => $page
                ->where('facets.properties.0.count', 5)
                ->where('facets.properties.1.count', 5)
                ->where('facets.availability', [
                    ['value' => 'vacant', 'count' => 4],
                    ['value' => 'occupied', 'count' => 1],
                ])
            );
    });

    test('sorts by occupancy', function () {
        $this->actingAs($this->superAdmin)
            ->get(route('rooms.index', ['sort' => 'occupancy', 'direction' => 'asc']))
            ->assertInertia(fn (Assert $page) => $page
                ->where('rooms.data.0.occupied', false)
            );
    });

    test('ignores other companies\' rooms', function () {
        Room::factory()->count(3)->create();

        $this->actingAs($this->superAdmin)
            ->get(route('rooms.index'))
            ->assertInertia(fn (Assert $page) => $page
                ->where('rooms.total', 10)
                ->where('summary.rooms', 10)
            );
    });

    test('offers each property\'s floors and blocks, shared with its shops and apartments, so a new room goes where the others are', function () {
        $byFloor = Property::factory()->create(['company_id' => $this->alQuoz->company_id]);
        $empty = Property::factory()->create(['company_id' => $this->alQuoz->company_id]);

        foreach ([['101', 1], ['102', 1], ['103', 2]] as [$number, $floor]) {
            Room::factory()->create(['property_id' => $byFloor->id, 'room_number' => $number, 'floor_number' => $floor, 'block' => null]);
        }

        $this->actingAs($this->superAdmin)
            ->get(route('rooms.create'))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where("layouts.{$this->alQuoz->id}", [
                    'mode' => 'block',
                    'guessed' => true,
                    'count' => 5,
                    'next' => '203',
                    'floors' => [
                        ['floor' => 0, 'count' => 0, 'next' => null, 'block' => 'A'],
                        ['floor' => 1, 'count' => 3, 'next' => '104', 'block' => 'A'],
                        ['floor' => 2, 'count' => 2, 'next' => '203', 'block' => 'A'],
                    ],
                    'blocks' => [
                        ['block' => 'A', 'count' => 5, 'next' => '203', 'floor' => 2],
                        ['block' => 'C', 'count' => 0, 'next' => null, 'floor' => 1],
                    ],
                ])
                ->where("layouts.{$byFloor->id}.mode", 'floor')
                ->where("layouts.{$byFloor->id}.floors.0", ['floor' => 1, 'count' => 2, 'next' => '104', 'block' => null])
                ->where("layouts.{$empty->id}", ['mode' => 'simple', 'guessed' => false, 'count' => 0, 'next' => '101', 'floors' => [], 'blocks' => []])
            );
    });

    test('adds a room with photos and refreshes the property totals', function () {
        Storage::fake('public');

        $this->actingAs($this->superAdmin)
            ->post(route('rooms.store'), validRoomInput($this->alQuoz, [
                'photos' => [UploadedFile::fake()->image('one.jpg'), UploadedFile::fake()->image('two.jpg')],
            ]))
            ->assertRedirect(route('rooms.index'))
            ->assertSessionHas('success', 'Room 301 was added to Al Quoz Worker Village.');

        $room = $this->alQuoz->rooms()->where('room_number', '301')->sole();

        expect($room->company_id)->toBe($this->alQuoz->company_id)
            ->and($room->roomType->slug)->toBe('dormitory')
            ->and($room->amenities)->toBe(['air_conditioning', 'wifi'])
            ->and((float) $room->monthly_rent)->toBe(2600.0);
        expect($room->attachments()->where('is_primary', true)->count())->toBe(1);
        expect($room->attachments()->count())->toBe(2);
        expect($this->alQuoz->refresh()->total_rooms)->toBe(6)
            ->and($this->alQuoz->total_capacity)->toBe(34);
        Storage::disk('public')->assertExists(str_replace('/storage/', '', $room->attachments()->first()->file_url));
    });

    test('rejects invalid rooms', function (array $overrides, string $field) {
        $this->actingAs($this->superAdmin)
            ->post(route('rooms.store'), validRoomInput($this->alQuoz, $overrides))
            ->assertSessionHasErrors($field);

        expect($this->alQuoz->rooms()->count())->toBe(5);
    })->with([
        'number taken in the property' => [['room_number' => '101'], 'room_number'],
        'sleeps nobody' => [['capacity' => 0], 'capacity'],
        'unknown amenity' => [['amenities' => ['pool']], 'amenities.0'],
    ]);

    test('saves every room as a dormitory, whatever type is sent', function () {
        $this->actingAs($this->superAdmin)
            ->post(route('rooms.store'), validRoomInput($this->alQuoz, ['room_type_id' => RoomType::where('slug', 'private_room')->value('id')]))
            ->assertSessionHasNoErrors();

        expect($this->alQuoz->rooms()->where('room_number', '301')->sole()->room_type_id)->toBe(RoomType::dormitoryId());
    });

    test('refuses a property from another company', function () {
        $otherProperty = Property::factory()->create();

        $this->actingAs($this->superAdmin)
            ->post(route('rooms.store'), validRoomInput($otherProperty))
            ->assertSessionHasErrors('property_id');

        expect($otherProperty->rooms()->count())->toBe(0);
    });

    test('updates a room, removing photos that were not kept', function () {
        $room = $this->alQuoz->rooms()->where('room_number', '101')->sole();
        [$cover, $interior] = $room->attachments()->orderBy('sort_order')->get();

        $this->actingAs($this->superAdmin)
            ->get(route('rooms.edit', $room))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('Rooms/Form')
                ->where('room.room_number', '101')
                ->has('room.photos', 2)
                ->missing('room.room_type_id')
                ->missing('roomTypes')
                ->missing('genderPolicies')
            );

        $this->actingAs($this->superAdmin)
            ->put(route('rooms.update', $room), validRoomInput($this->alQuoz, [
                'room_number' => '101',
                'capacity' => 10,
                'keep_photos' => [$interior->id],
            ]))
            ->assertRedirect(route('rooms.index'));

        expect($room->refresh()->capacity)->toBe(10);
        $this->assertSoftDeleted($cover);
        expect($interior->refresh()->is_primary)->toBeTrue();
        expect($this->alQuoz->refresh()->total_capacity)->toBe(32);
    });

    test('starts a new room vacant, whatever occupancy is typed', function () {
        $this->actingAs($this->superAdmin)
            ->post(route('rooms.store'), validRoomInput($this->alQuoz, ['is_occupied' => true]))
            ->assertSessionHasNoErrors();

        expect($this->alQuoz->rooms()->where('room_number', '301')->sole()->is_occupied)->toBeFalse();
    });

    test('refuses a room smaller than the people staying in it', function () {
        $room = $this->alQuoz->rooms()->where('room_number', '101')->sole();

        $this->actingAs($this->superAdmin)
            ->put(route('rooms.update', $room), validRoomInput($this->alQuoz, ['room_number' => '101', 'capacity' => $room->peopleStaying() - 1]))
            ->assertSessionHasErrors('capacity');

        expect($room->refresh()->capacity)->toBe(8);
    });

    test('shows a room with its details and photos', function () {
        $room = $this->alQuoz->rooms()->where('room_number', '101')->sole();

        $this->actingAs($this->superAdmin)
            ->get(route('rooms.show', $room))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('Rooms/Show')
                ->where('currency', 'AED')
                ->where('room.number', '101')
                ->where('room.property.code', 'HFM-AQZ-01')
                ->where('room.capacity', 8)
                ->where('room.photos.0.url', '/images/demo/room-dormitory.svg')
            );
    });

    test('hides other companies\' rooms', function () {
        $otherRoom = Room::factory()->create();

        $this->actingAs($this->superAdmin)->get(route('rooms.show', $otherRoom))->assertNotFound();
        $this->actingAs($this->superAdmin)->get(route('rooms.edit', $otherRoom))->assertNotFound();
        $this->actingAs($this->superAdmin)
            ->put(route('rooms.update', $otherRoom), validRoomInput($this->alQuoz))
            ->assertNotFound();
    });
});
